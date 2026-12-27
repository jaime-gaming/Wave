using System;
using System.Windows.Markup;

namespace Wave.Windows;

/// <summary>
/// Resolves a string from the string table in XAML. Hot paths that build their
/// markup at template instantiation time (the library row buttons) cannot read
/// the per-window ToolTip assignments ApplyLanguage performs, so they go
/// through this instead and follow the chosen language too.
/// </summary>
public sealed class LocalizeExtension : MarkupExtension
{
    public LocalizeExtension(string key) { Key = key; }
    public string Key { get; }
    public override object ProvideValue(IServiceProvider serviceProvider) => Localization.T(Key);
}
