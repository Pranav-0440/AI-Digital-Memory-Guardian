/**
 * AI Digital Memory Guardian — App Logic
 * Connects to Google Gemini API to analyze tasks and predict forgetting risk.
 */

// ===== DOM References =====
const apiKeyInput = document.getElementById('apiKeyInput');
const apiKeyToggle = document.getElementById('apiKeyToggle');
const taskInput = document.getElementById('taskInput');
const charCount = document.getElementById('charCount');
const clearBtn = document.getElementById('clearBtn');
const analyzeBtn = document.getElementById('analyzeBtn');
const resultsSection = document.getElementById('resultsSection');
const examplesSection = document.getElementById('examplesSection');
const bgParticles = document.getElementById('bgParticles');

// ===== Constants =====
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

const SYSTEM_PROMPT = `You are an AI Memory Guardian — an expert assistant that analyzes user tasks and predicts which tasks are likely to be forgotten.

Your analysis must be precise, helpful, and actionable.

Rules:
1. Identify tasks that do NOT have a clear time or deadline attached.
2. Identify tasks that seem low priority but are still important (easy to overlook).
3. Identify tasks with vague descriptions that users tend to procrastinate on.
4. Assign a risk level to EACH task: "High", "Medium", or "Low".
5. For tasks at risk, suggest a specific smart reminder time (e.g., "Tomorrow at 7 PM", "Today at 3 PM", "In 2 hours").
6. Provide a brief reason for the risk assessment.

IMPORTANT: You MUST respond ONLY with valid JSON in exactly this format, no markdown, no extra text:

{
  "analysis": [
    {
      "task": "Task name as entered by user",
      "risk": "High",
      "reminder": "Tomorrow at 7 PM",
      "reason": "No deadline specified, easy to overlook"
    },
    {
      "task": "Another task",
      "risk": "Low",
      "reminder": "No reminder needed",
      "reason": "Has a clear deadline"
    }
  ],
  "summary": "Brief 1-2 sentence overall assessment"
}

Analyze ALL tasks provided. Every task must appear in the analysis array.`;

// ===== Particles Background =====
function createParticles() {
  const count = 30;
  for (let i = 0; i < count; i++) {
    const particle = document.createElement('div');
    particle.className = 'particle';
    particle.style.left = Math.random() * 100 + '%';
    particle.style.animationDuration = (8 + Math.random() * 15) + 's';
    particle.style.animationDelay = Math.random() * 10 + 's';
    particle.style.width = particle.style.height = (1 + Math.random() * 2) + 'px';

    const colors = ['var(--accent-violet)', 'var(--accent-cyan)', 'var(--accent-fuchsia)'];
    particle.style.background = colors[Math.floor(Math.random() * colors.length)];

    bgParticles.appendChild(particle);
  }
}

// ===== API Key Toggle =====
apiKeyToggle.addEventListener('click', () => {
  const isPassword = apiKeyInput.type === 'password';
  apiKeyInput.type = isPassword ? 'text' : 'password';
});

// ===== Char Count =====
taskInput.addEventListener('input', () => {
  charCount.textContent = taskInput.value.length + ' characters';
});

// ===== Clear Button =====
clearBtn.addEventListener('click', () => {
  taskInput.value = '';
  charCount.textContent = '0 characters';
  taskInput.focus();
});

// ===== Example Data =====
const EXAMPLES = {
  example1: 'Submit IEEE project Friday\nBuy components\nUpdate GitHub README\nCall professor next week',
  example2: 'Finish assignment today 5 PM\nReview pull request\nBook dentist appointment\nReply to manager\'s email',
  example3: 'Prepare slides\nSend email to professor Monday\nFix bugs\nWater plants\nRenew library books'
};

// ===== Example Cards =====
document.querySelectorAll('.example-card').forEach(card => {
  card.addEventListener('click', () => {
    const tasks = EXAMPLES[card.id];
    if (tasks) {
      taskInput.value = tasks;
      charCount.textContent = taskInput.value.length + ' characters';
      taskInput.focus();

      // Subtle highlight animation
      card.style.transform = 'scale(0.97)';
      setTimeout(() => { card.style.transform = ''; }, 150);
    }
  });
});

// ===== Analyze Button =====
analyzeBtn.addEventListener('click', handleAnalyze);

async function handleAnalyze() {
  const apiKey = apiKeyInput.value.trim();
  const tasks = taskInput.value.trim();

  // Validation
  if (!apiKey) {
    showError('API Key Required', 'Please enter your Gemini API key above to continue.');
    apiKeyInput.focus();
    return;
  }

  if (!tasks) {
    showError('No Tasks Entered', 'Please type at least one task or note to analyze.');
    taskInput.focus();
    return;
  }

  // Start loading
  setLoading(true);
  resultsSection.innerHTML = '';

  try {
    const response = await callGeminiAPI(apiKey, tasks);
    const parsed = parseAIResponse(response);
    renderResults(parsed);
  } catch (err) {
    console.error('Analysis error:', err);
    showError('Analysis Failed', err.message || 'Something went wrong. Please check your API key and try again.');
  } finally {
    setLoading(false);
  }
}

// ===== Gemini API Call =====
async function callGeminiAPI(apiKey, userTasks) {
  const url = `${GEMINI_API_URL}?key=${apiKey}`;

  const body = {
    contents: [
      {
        parts: [
          { text: SYSTEM_PROMPT + '\n\nUser Tasks:\n' + userTasks }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.7,
      topP: 0.9,
      topK: 40,
      maxOutputTokens: 2048,
      responseMimeType: "application/json"
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    const msg = errorData?.error?.message || `API error (${res.status})`;
    throw new Error(msg);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    throw new Error('Empty response from Gemini. Please try again.');
  }

  return text;
}

// ===== Parse AI Response =====
function parseAIResponse(text) {
  // Try to extract JSON from the response
  let jsonStr = text.trim();

  // Remove possible markdown code fences
  jsonStr = jsonStr.replace(/^```json?\s*/i, '').replace(/```\s*$/i, '').trim();

  try {
    const parsed = JSON.parse(jsonStr);

    // Validate structure
    if (!parsed.analysis || !Array.isArray(parsed.analysis)) {
      throw new Error('Invalid response structure');
    }

    // Normalize risk levels
    parsed.analysis = parsed.analysis.map(item => ({
      task: item.task || 'Unknown task',
      risk: normalizeRisk(item.risk),
      reminder: item.reminder || 'No suggestion',
      reason: item.reason || 'No reason provided'
    }));

    return parsed;
  } catch (e) {
    console.error('Parse error:', e, 'Raw text:', text);
    throw new Error('Could not parse AI response. Please try again.');
  }
}

function normalizeRisk(risk) {
  if (!risk) return 'Medium';
  const r = risk.toLowerCase().trim();
  if (r.includes('high')) return 'High';
  if (r.includes('low')) return 'Low';
  return 'Medium';
}

// ===== Render Results =====
function renderResults(data) {
  const { analysis, summary } = data;

  // Count risks
  const counts = { High: 0, Medium: 0, Low: 0 };
  analysis.forEach(item => { counts[item.risk]++; });

  const hasRisks = counts.High > 0 || counts.Medium > 0;

  let html = `
    <div class="results-card glass-card">
      <div class="results-header">
        <div class="results-header-icon">${hasRisks ? '⚠️' : '✅'}</div>
        <div class="results-header-text">
          <h2>${hasRisks ? 'Memory Risk Analysis' : 'All Clear!'}</h2>
          <p>${summary || 'Analysis complete'}</p>
        </div>
      </div>
      <div class="results-body">
  `;

  if (!hasRisks && counts.Low === analysis.length) {
    html += `
      <div class="safe-result">
        <div class="safe-icon">🛡️</div>
        <div class="safe-title">Your memory is safe!</div>
        <div class="safe-subtitle">All tasks have clear deadlines. Low risk of forgetting.</div>
      </div>
    `;
  } else {
    // Sort: High first, then Medium, then Low
    const riskOrder = { High: 0, Medium: 1, Low: 2 };
    const sorted = [...analysis].sort((a, b) => riskOrder[a.risk] - riskOrder[b.risk]);

    sorted.forEach((item, i) => {
      const riskClass = item.risk.toLowerCase();
      const icon = item.risk === 'High' ? '🔴' : item.risk === 'Medium' ? '🟡' : '🟢';

      html += `
        <div class="task-result-item" style="animation-delay: ${i * 0.08}s">
          <div class="task-result-top">
            <div class="task-name">
              <span class="warning-icon">${icon}</span>
              ${escapeHTML(item.task)}
            </div>
            <span class="risk-badge ${riskClass}">
              <span class="risk-dot"></span>
              ${item.risk} Risk
            </span>
          </div>
          <div class="task-details">
            <div class="task-detail-row">
              <span class="detail-label">⏰ Reminder</span>
              <span class="detail-value reminder">${escapeHTML(item.reminder)}</span>
            </div>
            <div class="task-detail-row">
              <span class="detail-label">💡 Reason</span>
              <span class="detail-value reason">${escapeHTML(item.reason)}</span>
            </div>
          </div>
        </div>
      `;
    });
  }

  html += `
      </div>
      <div class="results-summary">
        <div class="summary-stat high">
          <span class="count">${counts.High}</span> High Risk
        </div>
        <div class="summary-stat medium">
          <span class="count">${counts.Medium}</span> Medium Risk
        </div>
        <div class="summary-stat low">
          <span class="count">${counts.Low}</span> Low Risk
        </div>
      </div>
    </div>
  `;

  resultsSection.innerHTML = html;

  // Scroll to results
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===== Error Display =====
function showError(title, message) {
  resultsSection.innerHTML = `
    <div class="error-card glass-card">
      <div class="error-icon">😔</div>
      <div class="error-title">${escapeHTML(title)}</div>
      <div class="error-msg">${escapeHTML(message)}</div>
    </div>
  `;
}

// ===== Loading State =====
function setLoading(isLoading) {
  analyzeBtn.disabled = isLoading;
  analyzeBtn.classList.toggle('loading', isLoading);
}

// ===== Utility =====
function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ===== Init =====
document.addEventListener('DOMContentLoaded', () => {
  createParticles();
});
