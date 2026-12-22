(() => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const controls = document.getElementById("voiceControls");
  const mic = document.getElementById("voiceInput");
  const read = document.getElementById("readReply");
  const status = document.getElementById("voiceStatus");
  const language = document.getElementById("voiceLanguage");
  const prompt = document.getElementById("prompt");
  if (!controls) return;
  controls.hidden = false;
  mic.hidden = !Recognition;
  language.hidden = !Recognition;
  read.hidden = !("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
  if (!Recognition) status.textContent = "Voice input is unavailable in this browser.";
  let active = null;
  mic.addEventListener("click", () => {
    if (active) { active.stop(); return; }
    const recognition = new Recognition();
    recognition.lang = language.value;
    recognition.interimResults = false;
    recognition.onstart = () => { mic.textContent = "Stop listening"; status.textContent = "Listening…"; };
    recognition.onresult = event => {
      const text = Array.from(event.results).map(result => result[0].transcript).join(" ");
      prompt.value = (prompt.value.trim() + " " + text).trim().slice(0, 2000);
      status.textContent = "Review the text before sending.";
      prompt.focus();
    };
    recognition.onerror = event => {
      status.textContent = event.error === "not-allowed" ? "Microphone permission was denied." : "Voice input unavailable. Please try again.";
    };
    recognition.onend = () => { active = null; mic.textContent = "Voice input"; };
    active = recognition;
    try { recognition.start(); } catch { active = null; status.textContent = "Could not start voice input."; }
  });
  read.addEventListener("click", () => {
    const replies = document.querySelectorAll("#messages .bubble.genie");
    const reply = replies[replies.length - 1];
    if (!reply?.textContent.trim()) { status.textContent = "No Genie reply to read yet."; return; }
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(reply.textContent);
    speech.lang = language.value;
    window.speechSynthesis.speak(speech);
    status.textContent = "Reading the latest reply.";
  });
})();