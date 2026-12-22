(() => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const controls = document.getElementById("voiceControls");
  const mic = document.getElementById("voiceInput");
  const read = document.getElementById("readReply");
  const status = document.getElementById("voiceStatus");
  const language = document.getElementById("voiceLanguage");
  const prompt = document.getElementById("prompt");
  if (!controls || !mic || !prompt) return;
  controls.hidden = false;
  read.hidden = !("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
  const help = () => {
    status.textContent = "Use your keyboard microphone on Android or iPhone, or press Windows + H on Windows. Review the text before sending.";
    prompt.focus();
  };
  if (!Recognition) {
    mic.textContent = "Dictation help";
    mic.addEventListener("click", help);
    returnRead();
    return;
  }
  let active = null;
  const errors = {
    "not-allowed": "Microphone permission was denied. You can use your keyboard microphone instead.",
    "service-not-allowed": "This browser does not allow its speech service here. Use your keyboard microphone instead.",
    "network": "The browser speech service could not connect. Use your keyboard microphone or try Chrome.",
    "audio-capture": "No microphone was found. Check your device microphone or use keyboard dictation.",
    "no-speech": "No speech was detected. Try again or use keyboard dictation."
  };
  mic.addEventListener("click", () => {
    if (active) { active.stop(); return; }
    const recognition = new Recognition();
    recognition.lang = language.value;
    recognition.interimResults = false;
    recognition.onstart = () => { mic.textContent = "Stop listening"; status.textContent = "Listening…"; };
    recognition.onresult = event => {
      const text = Array.from(event.results).slice(event.resultIndex).filter(r => r.isFinal).map(r => r[0].transcript).join(" ");
      if (text) prompt.value = (prompt.value.trim() + " " + text).trim().slice(0, 2000);
      status.textContent = "Review the text before sending.";
      prompt.focus();
    };
    recognition.onerror = event => {
      status.textContent = errors[event.error] || "Voice input could not start. Use your keyboard microphone or try Chrome.";
    };
    recognition.onend = () => { active = null; mic.textContent = "Voice input"; };
    active = recognition;
    try { recognition.start(); } catch { active = null; mic.textContent = "Voice input"; help(); }
  });
  returnRead();
  function returnRead() {
    read.addEventListener("click", () => {
      if (read.hidden) return;
      const replies = document.querySelectorAll("#messages .bubble.genie");
      const reply = replies[replies.length - 1];
      if (!reply?.textContent.trim()) { status.textContent = "No Genie reply to read yet."; return; }
      window.speechSynthesis.cancel();
      const speech = new SpeechSynthesisUtterance(reply.textContent);
      speech.lang = language.value;
      window.speechSynthesis.speak(speech);
      status.textContent = "Reading the latest reply.";
    });
  }
})();
