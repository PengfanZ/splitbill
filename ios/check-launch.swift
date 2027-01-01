// Run on the CI Mac against the simulator screenshot, outside the app.
import Foundation
import Vision

let screenshot = URL(fileURLWithPath: CommandLine.arguments[1])
let request = VNRecognizeTextRequest()
request.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(url: screenshot, options: [:]).perform([request])
let labels = request.results?.compactMap { $0.topCandidates(1).first?.string.lowercased() } ?? []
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
