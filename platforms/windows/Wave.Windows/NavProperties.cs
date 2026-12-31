using System.Windows;

namespace Wave.Windows;

/// <summary>
/// Attached state the navigation rows in the rail read to cross-fade their
/// selected background. The style animates a dedicated layer instead of
/// swapping <see cref="System.Windows.Controls.Control.Background"/>, so
/// moving between destinations lights the new row and releases the old one
/// instead of hard-cutting between the two.
/// </summary>
public static class NavProperties
{
    public static readonly DependencyProperty NavSelectedProperty =
        DependencyProperty.RegisterAttached(
            "NavSelected",
            typeof(bool),
            typeof(NavProperties),
            new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.AffectsRender));

    public static bool GetNavSelected(DependencyObject element) =>
        (bool)element.GetValue(NavSelectedProperty);

    public static void SetNavSelected(DependencyObject element, bool value) =>
        element.SetValue(NavSelectedProperty, value);
}
