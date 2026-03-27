import db from '../config/database';

const VERSION_ONGOING_RELEASE_STATUSES = ['pending', 'uploading', 'submitted', 'reviewing'];

export async function syncVersionStatus(versionId: number) {
  const version = await db('versions').where({ id: versionId }).first();
  if (!version) {
    return;
  }

  const releases = await db('releases')
    .where({ version_id: versionId })
    .select('status');

  let nextStatus = 'draft';
  let releaseTime = version.release_time || null;

  if (releases.length === 0) {
    nextStatus = 'draft';
  } else if (releases.some((release: any) => VERSION_ONGOING_RELEASE_STATUSES.includes(release.status))) {
    nextStatus = 'submitted';
  } else if (releases.some((release: any) => release.status === 'published')) {
    nextStatus = 'published';
    releaseTime = releaseTime || new Date();
  } else if (releases.some((release: any) => release.status === 'approved')) {
    nextStatus = 'approved';
  } else if (releases.some((release: any) => release.status === 'rejected')) {
    nextStatus = 'rejected';
  } else {
    nextStatus = 'draft';
    releaseTime = null;
  }

  await db('versions')
    .where({ id: versionId })
    .update({
      status: nextStatus,
      release_time: releaseTime,
      updated_at: db.fn.now(),
    });
}

export default syncVersionStatus;
