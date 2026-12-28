import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
const ranges: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
];
for (const [network, prefix] of ranges) blocked.addSubnet(network, prefix, "ipv4");

const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

/** IPv4 addresses can hide inside 6to4 and NAT64 prefixes, so those are refused too. */
const tunnelledV6 = new BlockList();
tunnelledV6.addSubnet("2001::", 32, "ipv6");
tunnelledV6.addSubnet("2002::", 16, "ipv6");

/** True for any address that is not on the public internet. */
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, "ipv4");
  if (family === 6) return !publicV6.check(address, "ipv6") || tunnelledV6.check(address, "ipv6");
  return true;
}
