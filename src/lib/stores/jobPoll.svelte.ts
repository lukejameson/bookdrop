/**
 * Shared job-polling store for upload/download progress tracking.
 * Used by +page.svelte and library/+page.svelte to avoid duplication.
 */

export interface PollState {
	status: string;
	progress: number;
}

export function createJobPoller() {
	let state = $state<PollState>({ status: '', progress: 0 });
	let intervalId: ReturnType<typeof setInterval> | null = null;
	let timeoutId: ReturnType<typeof setTimeout> | null = null;

	function clear() {
		if (intervalId) clearInterval(intervalId);
		if (timeoutId) clearTimeout(timeoutId);
		intervalId = null;
		timeoutId = null;
	}

	function reset() {
		clear();
		state = { status: '', progress: 0 };
	}

	function start(
		jobId: string,
		onComplete: () => void,
		onError?: (reason: string) => void
	) {
		reset();
		state.status = 'Processing...';
		state.progress = 0;

		intervalId = setInterval(async () => {
			try {
				const res = await fetch(`/api/job/${jobId}`);
				if (!res.ok) return;
				const data = await res.json();
				state.progress = data.progress ?? 0;
				if (data.state === 'completed') {
					reset();
					onComplete();
				} else if (data.state === 'failed') {
					const reason = data.failedReason || 'Unknown error';
					state.status = 'Failed: ' + reason;
					state.progress = 0;
					setTimeout(reset, 5000);
					onError?.(reason);
				}
			} catch {
				reset();
			}
		}, 2000);

		timeoutId = setTimeout(() => {
			reset();
		}, 300_000);
	}

	return {
		get state() { return state; },
		start,
		reset,
	};
}
