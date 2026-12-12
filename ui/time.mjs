// Converts wall time in the browser's own zone. Never let Date silently
// normalize a spring gap or select an occurrence in an autumn overlap.
export function browserClock() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const pad = v => String(v).padStart(2, '0')
  function local(instant) {
    const d = new Date(instant)
    return [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-') +
      'T' + [pad(d.getHours()),pad(d.getMinutes()),pad(d.getSeconds())].join(':')
  }
  function offset(instant) {
    const minutes = -new Date(instant).getTimezoneOffset()
    return 'UTC' + (minutes < 0 ? '−' : '+') + pad(Math.floor(Math.abs(minutes)/60)) + ':' + pad(Math.abs(minutes)%60)
  }
  function choices(wall) {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(wall)) return []
    const stamp = wall.length===16 ? wall+':00' : wall
    const utc = Date.parse(stamp+'Z')
    if (!Number.isFinite(utc)) return []
    const offsets = new Set()
    // Include both sides of changes, including half-hour and date-line jumps.
    for (let hours=-48;hours<=48;hours+=3) offsets.add(new Date(utc+hours*3600000).getTimezoneOffset())
    return [...offsets].map(value=>utc+value*60000).filter(ms=>local(ms)===stamp)
      .sort((a,b)=>a-b).map(ms=>({value:new Date(ms).toISOString().replace('.000Z','Z'),offset:offset(ms)}))
  }
  return { zone, local, offset, choices }
}
