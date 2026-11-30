export async function processMediaRetrievalPurgeJob({ job, repository, workerId }) {
  if (!["purge-user", "purge-asset"].includes(job.jobType)) {
    throw new TypeError("Only media retrieval purge jobs are supported.");
  }
  if (workerId && !await repository.heartbeatMediaRetrievalJob({ jobId: job.id, workerId })) {
    throw new Error("Media retrieval purge job lease expired.");
  }
  if (job.agentRunId) {
    await repository.appendAgentRunEvent({
      userId: job.userId, agentRunId: job.agentRunId, lifecycleStatus: "running",
      eventType: "committing", deliveryKey: `committing:${job.id}:root`,
      payload: { jobType: job.jobType },
    });
  }
  const purge = await repository.purgeMediaRetrievalArtifacts({
    userId: job.userId,
    mediaAssetId: job.jobType === "purge-asset" ? job.mediaAssetId : null,
  });
  if (!purge || Number(purge.residueCount) !== 0) {
    await repository.failMediaRetrievalJob({
      jobId: job.id,
      workerId,
      lifecycleStatus: "failed",
      failureCode: "retrieval_purge_incomplete",
    });
    return { status: "failed", failureCode: "retrieval_purge_incomplete" };
  }
  await repository.completeMediaRetrievalJob({
    jobId: job.id,
    workerId,
    checkpoint: {
      purged: true,
      deletedSegments: Number(purge.deletedSegments || 0),
      residueCount: 0,
    },
  });
  return { status: "succeeded" };
}
