import { useEffect, useRef, useState } from 'react';
import type { AITaskDTO } from '../../models/aiTask';
import {
  readSiteSubmission,
  prepareSiteSubmission,
  acknowledgeSiteSubmission,
  type SiteSubmission,
} from '../../services/siteSubmission';

export function useSiteSubmission({
  owner,
  enabled,
  onCreateDraft,
  onAccepted,
}: {
  owner: string;
  enabled: boolean;
  onCreateDraft: (payload: SiteSubmission) => Promise<{ task: AITaskDTO }>;
  onAccepted: (task: AITaskDTO) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [restoring, setRestoring] = useState(true);
  const [recoveryNotice, setRecoveryNotice] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const edited = useRef(false);
  const pending = useRef(false);
  const current = useRef(false);
  const available = useRef(enabled);
  available.current = enabled;

  // SiteBuilder keys this form by account and session, including on re-login.
  useEffect(() => {
    current.current = true;
    let cancelled = false;
    readSiteSubmission(owner)
      .then(saved => {
        if (cancelled || !saved) return;
        if (!edited.current) setPrompt(saved.prompt);
        setRecoveryNotice(true);
      })
      .catch(issue => {
        if (!cancelled)
          setError(
            issue instanceof Error ? issue.message : '无法恢复提交记录。',
          );
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
      current.current = false;
    };
  }, [owner]);

  const canCreate = Boolean(
    enabled && prompt.trim() && !restoring && !submitting,
  );
  const createDraft = async () => {
    if (!canCreate || !available.current || !current.current || pending.current)
      return;
    pending.current = true;
    setSubmitting(true);
    setError('');
    try {
      const submission = await prepareSiteSubmission(owner, prompt.trim());
      if (!current.current) return;
      setRecoveryNotice(true);
      if (!available.current) return;
      const { task } = await onCreateDraft(submission);
      if (task.kind !== 'site_draft' || !task.id)
        throw new Error('无法确认建站任务，请重试。');
      if (current.current) {
        setPrompt('');
        setRecoveryNotice(false);
        onAccepted(task);
      }
      try {
        await acknowledgeSiteSubmission(owner, submission.idempotencyKey);
      } catch {
        // The task was accepted. The saved request can be recovered on re-entry.
        console.info('[SiteSubmission] Could not clear the accepted request.');
      }
    } catch (issue) {
      if (current.current)
        setError(issue instanceof Error ? issue.message : '无法提交建站任务。');
    } finally {
      pending.current = false;
      if (current.current) setSubmitting(false);
    }
  };

  return {
    prompt,
    submitting,
    canCreate,
    createDraft,
    error,
    recoveryNotice: recoveryNotice && !submitting,
    editPrompt: (value: string) => {
      edited.current = true;
      setPrompt(value);
    },
  };
}
