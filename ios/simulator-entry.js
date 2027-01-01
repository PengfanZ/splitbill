// Injected by the simulator workflow only. Check WKWebView's media APIs
// without starting the microphone or transmitting any data.
async function tap(label) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const button = [...document.querySelectorAll('button')].find(element => element.textContent.trim().startsWith(label))
    if (button) {
      button.click()
      return
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error('Missing expense action')
}

async function checkEntry() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.AudioContext) {
    throw new Error('Missing recording support')
  }
  await tap('Add expense')
  await tap('Describe')
  await tap('Speak')
  await tap('Receipt')
  await tap('Choose from library')
}

void checkEntry()
