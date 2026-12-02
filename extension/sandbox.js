window.addEventListener("message", function once(e) {
  if (e.source !== window.parent || !e.data || e.data.type !== "mdv-html") return;
  window.removeEventListener("message", once);
  document.open();
  document.write(String(e.data.html));
  document.close();
});
