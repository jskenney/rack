// One-line hardware summary built from whatever a device happens to record.

const STORAGE_LABEL = {
  hdd: 'HDD',
  ssd: 'SSD',
  'nvme-m2': 'NVMe M.2',
  'nvme-u2': 'NVMe U.2',
  'nvme-u3': 'NVMe U.3',
};

const count = (item) => (Number.isInteger(item.count) && item.count > 0 ? item.count : 1);

export function storageLabel(type) {
  return STORAGE_LABEL[type] || type || 'drive';
}

export function cpuSummary(device) {
  const cpus = device.cpus || [];
  if (!cpus.length) return '';
  let totalCores = 0;
  let coresKnown = true;
  const parts = [];
  for (const cpu of cpus) {
    if (Number.isFinite(cpu.cores)) totalCores += cpu.cores * count(cpu);
    else coresKnown = false;
    if (cpu.model) parts.push(`${count(cpu)} × ${cpu.model}`);
  }
  const cores = coresKnown && totalCores ? `${totalCores} cores` : '';
  if (parts.length) return cores ? `${parts.join(', ')} (${cores})` : parts.join(', ');
  return cores;
}

export function memorySummary(device) {
  const memory = device.memory || [];
  if (!memory.length) return '';
  let total = 0;
  for (const m of memory) {
    if (!Number.isFinite(m.sizeGB)) return `${memory.reduce((n, x) => n + count(x), 0)} DIMMs`;
    total += m.sizeGB * count(m);
  }
  return `${total}GB`;
}

export function storageSummary(device) {
  return (device.storage || [])
    .map((s) => `${count(s)} × ${[s.size, storageLabel(s.type)].filter(Boolean).join(' ')}`)
    .join(', ');
}

export function hardwareSummary(device) {
  return [cpuSummary(device), memorySummary(device), storageSummary(device)]
    .filter(Boolean)
    .join(' · ');
}
