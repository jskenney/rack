// A made-up `lshw -json` report in the shape the tool writes, for the tests
// and as examples/lshw/web-01.json.

const dimm = (n, size) => ({
  id: `bank:${n}`, class: 'memory', claimed: true, slot: `DIMM_${n}`,
  ...(size
    // As real reports do for DDR5: no type in the description, and a clock that has wrapped round.
    ? { description: 'DIMM Synchronous Registered (Buffered) 4800 MHz (0.2 ns)', product: 'EX32G4800R', vendor: 'Example Memory', serial: `M00${n}`, units: 'bytes', size, width: 64, clock: 505032704 }
    : { description: 'DIMM DDR4 Synchronous [empty]', product: 'NO DIMM', vendor: 'NO DIMM', serial: 'NO DIMM' }),
});
const nic = (n, bus, extra) => ({
  id: `network:${n}`, class: 'network', claimed: true, description: 'Ethernet interface', vendor: 'Example Networks',
  businfo: bus, logicalname: `eno${n + 1}`, serial: `02:00:5e:10:00:0${'cd'[n]}`, units: 'bit/s', ...extra,
});

export const SAMPLE = {
  id: 'web-01', class: 'system', claimed: true, description: 'Rack Mount Chassis',
  product: 'ES-1100 (To be filled by O.E.M.)', vendor: 'Example Systems', version: '1.0', serial: 'ESX1100A0042', width: 64,
  children: [{
    id: 'core', class: 'bus', claimed: true, description: 'Motherboard', product: 'X12-EX', vendor: 'Example Boards', serial: 'BRD0042',
    children: [
      { id: 'firmware', class: 'memory', description: 'BIOS', vendor: 'Example BIOS Inc.', version: '2.4', date: '03/14/2025', units: 'bytes', size: 65536 },
      { id: 'cpu:0', class: 'processor', product: 'Example EX 6330P 28-Core Processor', vendor: 'Example Corp.', slot: 'CPU1', units: 'Hz', size: 1500000000, capacity: 4500000000, configuration: { cores: '28', enabledcores: '28', threads: '56' } },
      { id: 'cpu:1', class: 'processor', product: 'Example EX 6330P 28-Core Processor', vendor: 'Example Corp.', slot: 'CPU2', units: 'Hz', size: 3100000000, capacity: 4500000000, configuration: { cores: '28', enabledcores: '28', threads: '56' } },
      { id: 'cache:0', class: 'memory', description: 'L1 cache', units: 'bytes', size: 2293760 },
      { id: 'memory', class: 'memory', description: 'System Memory', units: 'bytes', size: 137438953472, children: [dimm(0, 34359738368), dimm(1, 34359738368), dimm(2, 34359738368), dimm(3, 34359738368), dimm(4, 0), dimm(5, 0)] },
      {
        id: 'pci', class: 'bridge', businfo: 'pci@0000:00:00.0', description: 'Host bridge',
        children: [
          nic(0, 'pci@0000:18:00.0', { product: 'Ethernet Controller 10G', size: 10000000000, capacity: 10000000000, configuration: { autonegotiation: 'on', driver: 'exnic', ip: '10.10.0.12', link: 'yes', port: 'twisted pair', speed: '10Gbit/s' } }),
          nic(1, 'pci@0000:18:00.1', { product: 'Ethernet Controller 10G', capacity: 10000000000, configuration: { driver: 'exnic', link: 'no', port: 'twisted pair' } }),
          { id: 'network:2', class: 'network', description: 'Ethernet interface', product: 'Ethernet Virtual Function', businfo: 'pci@0000:18:02.0', logicalname: 'eno1v0', serial: '02:00:5e:20:00:99' },
          { id: 'display', class: 'display', description: 'VGA compatible controller', product: 'ASPEED Graphics Family', vendor: 'ASPEED Technology, Inc.', businfo: 'pci@0000:03:00.0' },
          { id: 'display:3', class: 'display', description: 'VGA compatible controller', product: 'Example Devices', vendor: 'Example Devices', businfo: 'pci@0000:0c:00.0' },
          { id: 'display:2', class: 'display', description: 'VGA compatible controller', product: 'Raphael', vendor: 'Example Devices', businfo: 'pci@0000:0b:00.0' },
          // A two-port 100G card linked at 40G: no "port", no "fibre", only a link speed.
          { id: 'network:3', class: 'network', description: 'Ethernet interface', product: 'EX27800 Family [ExampleNet-5]', vendor: 'Example Networks', businfo: 'pci@0000:c1:00.0', logicalname: 'enp193s0f0np0', serial: '02:00:5e:30:00:01', units: 'bit/s', capacity: 40000000000, configuration: { driver: 'exnet', link: 'no' }, capabilities: { ethernet: true, physical: 'Physical interface', '40000bt-fd': '40Gbit/s (full duplex)' } },
          { id: 'network:4', class: 'network', description: 'Ethernet interface', product: 'EX27800 Family [ExampleNet-5]', vendor: 'Example Networks', businfo: 'pci@0000:c1:00.1', logicalname: 'enp193s0f1np1', serial: '02:00:5e:30:00:02', units: 'bit/s', capacity: 40000000000, configuration: { driver: 'exnet', ip: '172.16.0.12', link: 'yes' }, capabilities: { ethernet: true, physical: 'Physical interface', '40000bt-fd': '40Gbit/s (full duplex)' } },
          {
            id: 'raid', class: 'storage', description: 'RAID bus controller', product: 'ExampleRAID 12G SAS39xx', vendor: 'Example Logic', businfo: 'pci@0000:45:00.0', logicalname: 'scsi0',
            children: [{ id: 'disk', class: 'disk', description: 'SCSI Disk', product: 'ER9560-16i', vendor: 'EXAMPLE', businfo: 'scsi@0:3.111.0', logicalname: '/dev/sdc', serial: '00a2000000000000', units: 'bytes', size: 72006119874560 }],
          },
          { id: 'display:1', class: 'display', description: 'VGA compatible controller', product: 'EX 4000 Compute', vendor: 'Example Graphics', businfo: 'pci@0000:65:00.0' },
          {
            id: 'sata', class: 'storage', description: 'SATA controller', product: 'C620 SATA Controller [AHCI mode]', vendor: 'Example Corp.', businfo: 'pci@0000:00:17.0',
            children: [
              { id: 'disk:0', class: 'disk', description: 'ATA Disk', product: 'EXAMPLE SSD 960', vendor: 'ATA', businfo: 'scsi@0:0.0.0', logicalname: '/dev/sda', serial: 'S1', units: 'bytes', size: 960197124096 },
              { id: 'disk:1', class: 'disk', description: 'ATA Disk', product: 'EXAMPLE SSD 960', vendor: 'ATA', businfo: 'scsi@1:0.0.0', logicalname: '/dev/sdb', serial: 'S2', units: 'bytes', size: 960197124096 },
              { id: 'cdrom', class: 'disk', description: 'DVD reader', product: 'Virtual CDROM', businfo: 'scsi@5:0.0.0', logicalname: '/dev/sr0' },
            ],
          },
          {
            id: 'nvme', class: 'storage', description: 'NVMe device', product: 'EXAMPLE NV1920', vendor: 'Example Chip Maker Co., Ltd.', businfo: 'pci@0000:5e:00.0', logicalname: '/dev/nvme0', serial: 'N1',
            children: [
              { id: 'namespace:0', class: 'disk', description: 'NVMe disk', logicalname: 'hwmon2' },
              { id: 'namespace:1', class: 'disk', description: 'NVMe disk', businfo: 'nvme@0:1', logicalname: '/dev/nvme0n1', units: 'bytes', size: 1920383410176 },
            ],
          },
        ],
      },
    ],
  },
  // Watts, though the report calls the unit mWh; one supply is named only in its description.
  { id: 'power:0', class: 'power', description: 'PWS-800', vendor: 'Example Power', serial: 'P1', units: 'mWh', capacity: 800 },
  { id: 'power:1', class: 'power', description: 'PWS-800', product: 'PWS-800', vendor: 'Example Power', serial: 'P2', units: 'mWh', capacity: 800 },
  { id: 'network', class: 'network', description: 'Ethernet interface', logicalname: 'docker0', serial: '02:42:00:00:00:01', configuration: { ip: '172.17.0.1' } },
  ],
};
