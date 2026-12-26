// Mac Workbench — battery wording, and the results of the hands-on hardware tests.
const TESTS = { keyboard: 'Keyboard', mouse: 'Mouse and trackpad', screen: 'Screen', sound: 'Speakers', mic: 'Microphone', battery: 'Battery' };
// b is what health.battery() read, or null on a Mac without one
function battery(b) {
  if (!b) return { batteries: [], charge: null, plugged: null };
  const p = b.pct, service = /service|replace|poor|check/i.test(b.condition || '');
  const level = service || (p && p < 70) ? 'bad' : !p ? '' : p >= 80 ? 'good' : 'warn';
  const text = service ? 'macOS says this battery needs service.' : !p ? "This battery doesn't report its capacity." : p >= 80 ? 'Good. It holds most of its original charge.' : p >= 70 ? 'Worn. Expect noticeably shorter time unplugged.' : 'Poor. Replace it if the laptop is used unplugged.';
  return { batteries: [{ health: p, level, text, cycles: b.cycles, full: b.full, design: b.design, name: b.condition ? `Condition: ${b.condition}` : '' }], charge: b.charge, plugged: b.plugged };
}
function result(id, ok, note) {
  if (!Object.hasOwn(TESTS, id)) throw new Error('Unknown test');
  return { ok: !!ok, note: String(note || '').replace(/\s+/g, ' ').trim().slice(0, 300), at: Date.now() };
}
module.exports = { TESTS, battery, result };
