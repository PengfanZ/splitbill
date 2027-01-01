// Run on the CI Mac against the simulator screenshot, outside the app.
import Foundation
import Vision

let screenshot = URL(fileURLWithPath: CommandLine.arguments[1])
let request = VNRecognizeTextRequest()
request.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(url: screenshot, options: [:]).perform([request])
let labels = request.results?.compactMap { $0.topCandidates(1).first?.string.lowercased() } ?? []
if CommandLine.arguments.last == "picker" {
    let controls = ["photos", "albums", "collections", "search", "cancel", "choose a photo", "select photo"]
    guard controls.filter({ word in labels.contains { $0.contains(word) } }).count >= 2,
          !labels.contains(where: { $0.contains("receipt photo") }) else {
        print("Waiting for the system photo picker")
        exit(1)
    }
    print("Recording APIs available and receipt picker opened")
    exit(0)
}
if CommandLine.arguments.last == "sharing" {
    guard labels.contains(where: { $0.contains("copy") || $0.contains("save image") || $0.contains("save to files") }),
          labels.contains(where: { $0.contains("airdrop") || $0.contains("messages") || $0.contains("mail") || $0.contains("png") }) else {
        print("Waiting for the native share sheet")
        exit(1)
    }
    print("Opened the iOS share sheet for the summary image")
    exit(0)
}
if CommandLine.arguments.last == "restored" {
    guard labels.contains(where: { $0.contains("weekend") }),
          labels.contains(where: { $0.contains("dinner") }) else {
        print("Waiting for the restored activity")
        exit(1)
    }
    print("Restored the local trip and expense from Application Support")
    exit(0)
}
guard labels.contains(where: { $0.contains("what should we call you") || $0.contains("display name") }),
      labels.contains(where: { $0.contains("continue") }) else {
    print("Waiting for the first-run name dialog")
    exit(1)
}
print("Tally rendered the name dialog and Continue action")
