import AppKit
import QuartzCore

/// The run loop owns the link and its target. Neither retains the town view.
@available(macOS 14.0, *)
@MainActor
private final class DisplayTick: NSObject {
    weak var view: TownView?

    init(_ view: TownView) { self.view = view }

    @objc func draw(_ link: CADisplayLink) {
        // Sample motion at presentation time. Late callbacks skip straight to
        // the current position instead of replaying missed simulation steps.
        let lead = max(0, min(0.05, link.targetTimestamp - CACurrentMediaTime()))
        view?.renderFrame(at: Date().addingTimeInterval(lead))
    }
}

@MainActor
final class FrameClock {
    private var cancel: (() -> Void)?
    private(set) var rate = 0

    deinit { cancel?() }

    func stop() {
        cancel?()
        cancel = nil
        rate = 0
    }

    func start(view: TownView, screen: NSScreen?, rate: Int) {
        stop()
        self.rate = rate
        if #available(macOS 14.0, *), rate > 1 {
            let target = DisplayTick(view)
            // Desktop windows can be marked occluded by transparent Finder
            // layers. A screen link keeps ticking independently of that flag.
            let link = screen?.displayLink(target: target, selector: #selector(DisplayTick.draw))
                ?? view.displayLink(target: target, selector: #selector(DisplayTick.draw))
            let fps = Float(rate)
            link.preferredFrameRateRange = CAFrameRateRange(minimum: fps, maximum: fps, preferred: fps)
            link.add(to: .main, forMode: .common)
            cancel = { link.invalidate() }
        } else {
            // macOS 13 and the one-second Reduce Motion status refresh.
            let timer = Timer(timeInterval: 1 / Double(rate), repeats: true) { [weak view] _ in
                MainActor.assumeIsolated { view?.renderFrame() }
            }
            RunLoop.main.add(timer, forMode: .common)
            cancel = { timer.invalidate() }
        }
    }
}
