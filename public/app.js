const statusBox = document.getElementById("statusBox");
const generatedReplyBox = document.getElementById("generatedReplyBox");
const generateRawBox = document.getElementById("generateRawBox");
const evaluateRawBox = document.getElementById("evaluateRawBox");

const generateForm = document.getElementById("generateForm");
const evaluateForm = document.getElementById("evaluateForm");
const loadDemoBtn = document.getElementById("loadDemoBtn");
const useGeneratedReplyBtn = document.getElementById("useGeneratedReplyBtn");

const generateSubjectInput = document.getElementById("generateSubject");
const generateBodyInput = document.getElementById("generateBody");
const benchmarkIdInput = document.getElementById("benchmarkId");
const evaluateSubjectInput = document.getElementById("evaluateSubject");
const evaluateBodyInput = document.getElementById("evaluateBody");
const expectedReplyInput = document.getElementById("expectedReply");
const evaluateGeneratedReplyInput = document.getElementById("evaluateGeneratedReply");

const API_BASE_URL = window.API_BASE_URL || "http://127.0.0.1:3000";

const demoData = {
  benchmark_id: 1,
  email_subject: "Quick shift on Thursday sync?",
  email_body:
    "Hi Tom, Hope you're doing well! I need to move our weekly product sync from Thursday 10 AM to Thursday 2 PM, since I have a dentist appointment in the morning. Would 2 PM work for you and the rest of the design team? If not, Friday 11 AM is my backup slot. Let me know what suits you best. Thanks so much for being flexible, Priya",
  expected_reply:
    "Hi Priya, Thursday at 2 PM works perfectly for me — I'll update the calendar invite and loop in the design team. No need for the Friday backup. Hope the dentist appointment goes smoothly! See you Thursday. Best, Tom",
};

function setStatus(message) {
  statusBox.textContent = message;
}

function prettyPrint(value) {
  return JSON.stringify(value, null, 2);
}

async function readJsonResponse(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function fetchHealth() {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    const data = await readJsonResponse(response);
    setStatus(prettyPrint(data));
  } catch (error) {
    setStatus(`Health check failed: ${error.message}`);
  }
}

function loadDemoData() {
  generateSubjectInput.value = demoData.email_subject;
  generateBodyInput.value = demoData.email_body;
  benchmarkIdInput.value = demoData.benchmark_id;
  evaluateSubjectInput.value = demoData.email_subject;
  evaluateBodyInput.value = demoData.email_body;
  expectedReplyInput.value = demoData.expected_reply;
  evaluateGeneratedReplyInput.value = demoData.expected_reply;
  generatedReplyBox.textContent = demoData.expected_reply;
  generateRawBox.textContent = "Demo data loaded. Generate or evaluate to continue.";
  evaluateRawBox.textContent = "Demo data loaded. Evaluate to continue.";
  setStatus("Demo benchmark 1 loaded.");
}

generateForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    email_subject: generateSubjectInput.value.trim(),
    email_body: generateBodyInput.value.trim(),
  };

  generateRawBox.textContent = "Generating reply...";

  try {
    const response = await fetch(`${API_BASE_URL}/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await readJsonResponse(response);
    generateRawBox.textContent = prettyPrint({
      status: response.status,
      ...data,
    });

    if (!response.ok) {
      generatedReplyBox.textContent = "Generation failed.";
      setStatus(`Generate failed with status ${response.status}.`);
      return;
    }

    generatedReplyBox.textContent = data.reply || "No reply returned.";
    evaluateGeneratedReplyInput.value = data.reply || "";
    setStatus("Reply generated successfully.");
  } catch (error) {
    generateRawBox.textContent = `Generation failed: ${error.message}`;
    setStatus("Generate request failed.");
  }
});

evaluateForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    benchmark_id: Number(benchmarkIdInput.value),
    email_subject: evaluateSubjectInput.value.trim(),
    email_body: evaluateBodyInput.value.trim(),
    expected_reply: expectedReplyInput.value.trim(),
    generated_reply: evaluateGeneratedReplyInput.value.trim(),
  };

  evaluateRawBox.textContent = "Evaluating reply...";

  try {
    const response = await fetch(`${API_BASE_URL}/evaluate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await readJsonResponse(response);
    evaluateRawBox.textContent = prettyPrint({
      status: response.status,
      ...data,
    });
    setStatus(response.ok ? "Evaluation complete." : `Evaluate failed with status ${response.status}.`);
  } catch (error) {
    evaluateRawBox.textContent = `Evaluation failed: ${error.message}`;
    setStatus("Evaluate request failed.");
  }
});

loadDemoBtn.addEventListener("click", loadDemoData);

useGeneratedReplyBtn.addEventListener("click", () => {
  evaluateGeneratedReplyInput.value = generatedReplyBox.textContent || "";
  setStatus("Copied generated reply into evaluation form.");
});

fetchHealth();
