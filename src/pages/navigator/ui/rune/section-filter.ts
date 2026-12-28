export function renderRuneSectionFilter(
  ui: UiLibrary,
  editor: Editor,
  key: string,
  label: string,
  placeholder: string,
) {
  return ui.field({
    key,
    w: 'full',
    minW: 0,
    editor,
    icon: 'magnifying-glass',
    placeholder,
    label,
    clearable: editor.Text().length > 0,
  })
}
