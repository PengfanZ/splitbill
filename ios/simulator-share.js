// CI adds this driver to the generated simulator bundle only, after testing
// normal onboarding and restart. Exercise the real React export and Swift sheet.
const waitForShare = window.setInterval(() => {
  const share = document.querySelector('.share-button')
  if (!share) return
  window.clearInterval(waitForShare)
  share.click()
  const waitForImage = window.setInterval(() => {
    const image = [...document.querySelectorAll('.share-summary-action')]
      .find(button => button.textContent.includes('Export share image'))
    if (!image) return
    window.clearInterval(waitForImage)
    image.click()
  }, 100)
}, 200)
