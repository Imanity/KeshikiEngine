/** 部分浏览器没有这一接口 */
interface NetworkInformation {
  /** 用户在系统或浏览器中要求节省流量 */
  saveData?: boolean;
  type?: string;
}

/** 使用手机流量或要求节省流量时，只下载看得见的，不求精细 */
export function savesData() {
  const { connection } = navigator as Navigator & { connection?: NetworkInformation };
  return connection?.saveData === true || connection?.type === 'cellular';
}
