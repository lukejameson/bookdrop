<script lang="ts">
	import { tick } from 'svelte';

	let {
		open = $bindable(false),
		onSubmit,
		pastedUrl = $bindable('')
	}: {
		open: boolean;
		onSubmit: (url: string) => void;
		pastedUrl?: string;
	} = $props();
	let url = $state('');
	let loading = $state(false);
	let inputRef = $state<HTMLInputElement | undefined>(undefined);

	function isValidUrl(str: string): boolean {
		try {
			new URL(str);
			return true;
		} catch {
			return false;
		}
	}

	async function tryReadClipboard() {
		if (!navigator.clipboard?.readText) return;
		try {
			const text = await navigator.clipboard.readText();
			if (isValidUrl(text) && !url) {
				url = text.trim();
			}
		} catch {
			// Silently fail — clipboard access denied or requires gesture
		}
	}

	$effect(() => {
		if (open) {
			tick().then(async () => {
				inputRef?.focus();
				if (pastedUrl) {
					url = pastedUrl;
					pastedUrl = '';
				} else if (!url) {
					await tryReadClipboard();
				}
			});
		}
	});

	function submit(e: Event) {
		e.preventDefault();
		if (!url.trim()) return;
		loading = true;
		onSubmit(url.trim());
		url = '';
		loading = false;
		open = false;
	}

	function close() {
		open = false;
		url = '';
	}
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onclick={close} onkeydown={(e) => e.key === 'Escape' && close()} role="button" tabindex="-1">
		<form
			onsubmit={submit}
			class="w-full sm:w-96 bg-white sm:rounded-xl rounded-t-xl p-6 pb-6 sm:pb-6 shadow-xl"
		>
			<h3 class="text-lg font-semibold text-slate-800 mb-3">Import from URL</h3>
			<input
				bind:this={inputRef}
				type="url"
				bind:value={url}
				placeholder="https://example.com/book.epub"
				required
				class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 mb-4"
			/>
			<div class="flex gap-2">
				<button
					type="button"
					onclick={close}
					class="flex-1 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
				>
					Cancel
				</button>
				<button
					type="submit"
					disabled={loading}
					class="flex-1 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:bg-cyan-400 transition-colors"
				>
					{loading ? 'Adding...' : 'Add'}
				</button>
			</div>
		</form>
	</div>
{/if}
