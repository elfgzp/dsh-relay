// 隧道适配器注册表——按产品决策只保留 frp 一条外接隧道路径（自建中继之外的唯一选项）

import { frp } from './frp.mjs';

export const ADAPTERS = { frp };

export function getAdapter(id) {
  return ADAPTERS[id] ?? null;
}

export function listAdapters() {
  return Object.values(ADAPTERS);
}
