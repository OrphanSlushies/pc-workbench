// PC Workbench — what a blue screen's stop code usually means. A pointer to where to look first, not proof.
const WHY = {
  memory: ['usually memory. Run Test memory in Repairs', 'repair'], drive: ['often the drive. Back up first, then check it with CrystalDiskInfo', 'tools'], graphics: ['usually the graphics driver', 'nv'],
  driver: ['usually a driver. BlueScreenView can name it', 'tools'], windows: ['often damaged Windows files or the drive. Run Repair Windows files', 'repair'], hardware: ['usually hardware: heat, power, memory or an overclock', ''], either: ['a driver or the memory. BlueScreenView can name the driver', 'tools'],
};
const CODES = {
  0x0a: ['IRQL_NOT_LESS_OR_EQUAL', 'either'], 0x19: ['BAD_POOL_HEADER', 'either'], 0x1a: ['MEMORY_MANAGEMENT', 'memory'], 0x1e: ['KMODE_EXCEPTION_NOT_HANDLED', 'driver'], 0x24: ['NTFS_FILE_SYSTEM', 'drive'],
  0x3b: ['SYSTEM_SERVICE_EXCEPTION', 'driver'], 0x4e: ['PFN_LIST_CORRUPT', 'memory'], 0x50: ['PAGE_FAULT_IN_NONPAGED_AREA', 'either'], 0x77: ['KERNEL_STACK_INPAGE_ERROR', 'drive'], 0x7a: ['KERNEL_DATA_INPAGE_ERROR', 'drive'],
  0x7b: ['INACCESSIBLE_BOOT_DEVICE', 'drive'], 0x7e: ['SYSTEM_THREAD_EXCEPTION_NOT_HANDLED', 'driver'], 0x7f: ['UNEXPECTED_KERNEL_MODE_TRAP', 'hardware'], 0x9f: ['DRIVER_POWER_STATE_FAILURE', 'driver'], 0xc2: ['BAD_POOL_CALLER', 'driver'],
  0xc4: ['DRIVER_VERIFIER_DETECTED_VIOLATION', 'driver'], 0xd1: ['DRIVER_IRQL_NOT_LESS_OR_EQUAL', 'driver'], 0xef: ['CRITICAL_PROCESS_DIED', 'windows'], 0xf4: ['CRITICAL_OBJECT_TERMINATION', 'drive'], 0xfc: ['ATTEMPTED_EXECUTE_OF_NOEXECUTE_MEMORY', 'driver'],
  0x101: ['CLOCK_WATCHDOG_TIMEOUT', 'hardware'], 0x109: ['CRITICAL_STRUCTURE_CORRUPTION', 'either'], 0x116: ['VIDEO_TDR_FAILURE', 'graphics'], 0x119: ['VIDEO_SCHEDULER_INTERNAL_ERROR', 'graphics'], 0x124: ['WHEA_UNCORRECTABLE_ERROR', 'hardware'],
  0x12b: ['FAULTY_HARDWARE_CORRUPTED_PAGE', 'memory'], 0x133: ['DPC_WATCHDOG_VIOLATION', 'driver'], 0x139: ['KERNEL_SECURITY_CHECK_FAILURE', 'either'], 0x13a: ['KERNEL_MODE_HEAP_CORRUPTION', 'driver'], 0x154: ['UNEXPECTED_STORE_EXCEPTION', 'drive'],
  0xc000021a: ['WINLOGON_FATAL_ERROR', 'windows'],
};
// text is what Windows logged, such as "0x0000001a (0x0000000000041792, ...)"
function explain(text) {
  const m = String(text || '').match(/0x([0-9a-f]{1,16})\b/i); if (!m) return null;
  const n = parseInt(m[1], 16), c = CODES[n], code = '0x' + n.toString(16).toUpperCase();
  return c ? { code, name: c[0], kind: c[1], why: WHY[c[1]][0], go: WHY[c[1]][1] } : { code, name: 'Stop code', kind: '', why: 'look up this code, or open BlueScreenView', go: 'tools' };
}
const list = (raw) => (raw == null ? [] : Array.isArray(raw) ? raw : [raw]).map((x) => ({ at: x.at, ...explain(x.text) })).filter((x) => x.code);
// The one line for the health check: the newest crash, and whether they agree
function summary(L) {
  if (!L.length) return null; const same = L.length > 1 && L.every((x) => x.code === L[0].code), x = L[0];
  return { text: `${same ? 'Each time' : L.length > 1 ? 'The latest' : 'It'} was ${x.name} (${x.code}): ${x.why}.${!same && L.length > 1 && new Set(L.map((y) => y.code)).size > 2 ? ' The codes differ, which often points to memory.' : ''}`, go: x.go };
}
module.exports = { CODES, WHY, explain, list, summary };
