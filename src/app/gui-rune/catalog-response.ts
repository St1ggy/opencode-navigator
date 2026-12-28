// Older endpoints omit the location. When supplied it must match the
// directory used in the selected server request, including on readback.
export function catalogData(session: Session, json: unknown) {
  if (!json || typeof json !== 'object' || !('data' in json)) return

  if ('location' in json) {
    const { location } = json

    if (
      !location ||
      typeof location !== 'object' ||
      !('directory' in location) ||
      location.directory !== session.directory
    )
      return
  }

  return json.data
}
