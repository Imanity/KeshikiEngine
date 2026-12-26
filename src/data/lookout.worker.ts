import { lookoutOver } from '../core/terrain/elevation-map.ts';
import type { LookoutJob, LookoutReply } from './terrain.ts';

let look: ReturnType<typeof lookoutOver> | null = null;

function work(job: LookoutJob): LookoutReply | null {
  if ('levels' in job) {
    look = lookoutOver(job.levels, job.trees);
    return null;
  }
  if (!look) return { error: '还没有地形' };
  return { glance: look(job, job.outlook, job) };
}

self.onmessage = ({ data }: MessageEvent<LookoutJob>) => {
  let reply: LookoutReply | null;
  try {
    reply = work(data);
  } catch (error) {
    reply = { error: String(error) };
  }
  if (reply) self.postMessage(reply);
};
