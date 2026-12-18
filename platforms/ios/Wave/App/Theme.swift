import SwiftUI
import UIKit
import WaveCore







enum WaveTheme {
    private static func adaptive(_ light: UIColor, _ dark: UIColor) -> Color {
        Color(uiColor: UIColor { traits in traits.userInterfaceStyle == .dark ? dark : light })
    }

    // The web's hue-226 palette, expressed as the same HSL numbers the browser and the
    // Android build derive, so all three platforms are tone-identical.
    private static func hsl(_ hue: Double, _ saturation: Double, _ lightness: Double) -> UIColor {
        UIColor(hue: hue / 360, saturation: saturation, brightness: lightness, alpha: 1)
    }

    static let background = adaptive(hsl(226, 0.25, 0.96), hsl(226, 0.18, 0.09))
    static let surface = adaptive(hsl(226, 0.30, 0.99), hsl(226, 0.18, 0.12))
    static let surfaceRaised = adaptive(hsl(226, 0.27, 0.87), hsl(226, 0.20, 0.21))
    static let accent = adaptive(hsl(226, 0.48, 0.35), hsl(226, 0.58, 0.80))
    static let text = adaptive(hsl(226, 0.28, 0.15), hsl(226, 0.25, 0.94))
    static let muted = adaptive(hsl(226, 0.18, 0.36), hsl(226, 0.18, 0.74))

    static func loc(_ english: String) -> String {
        NSLocalizedString(english, comment: "")
    }


    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
    }
}
