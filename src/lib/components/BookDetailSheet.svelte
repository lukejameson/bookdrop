<script lang="ts">
	import type { InferSelectModel } from 'drizzle-orm';
	import type { books } from '$lib/server/db/schema';

	let {
		book,
		open = $bindable(false),
		onDelete,
		onRefresh,
		onUpdate
	}: {
		book: InferSelectModel<typeof books> | null;
		open: boolean;
		onDelete: () => void;
		onRefresh: () => void;
		onUpdate: (data: { title?: string; author?: string; description?: string; isbn?: string; coverUrl?: string }) => void;
	} = $props();

	let deleting = $state(false);
	let refreshing = $state(false);
	let editing = $state(false);
	let saving = $state(false);

	let editTitle = $state('');
	let editAuthor = $state('');
	let editDescription = $state('');
	let editIsbn = $state('');
	let editCoverUrl = $state('');

	function startEdit() {
		editTitle = book?.title ?? '';
		editAuthor = book?.author ?? '';
		editDescription = book?.description ?? '';
		editIsbn = book?.isbn ?? '';
		editCoverUrl = book?.coverUrl ?? '';
		editing = true;
	}

	function cancelEdit() {
		editing = false;
	}

	async function saveEdit() {
		saving = true;
		await onUpdate({
			title: editTitle,
			author: editAuthor,
			description: editDescription,
			isbn: editIsbn,
			coverUrl: editCoverUrl
		});
		saving = false;
		editing = false;
	}

	async function handleDelete() {
		if (!confirm('Delete this book?')) return;
		deleting = true;
		await onDelete();
		deleting = false;
		open = false;
	}

	async function handleRefresh() {
		refreshing = true;
		await onRefresh();
		refreshing = false;
	}

	function fmtSize(bytes?: number | null) {
		if (!bytes) return '';
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}
</script>

{#if open && book}
	<div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onclick={() => open = false} role="presentation">
		<div
			class="w-full sm:w-[28rem] bg-white sm:rounded-xl rounded-t-xl shadow-xl max-h-[85vh] overflow-y-auto"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="p-5 pb-safe space-y-4">
				{#if editing}
					<div class="space-y-3">
						<div>
							<label class="block text-xs font-medium text-slate-500 mb-1">Title</label>
							<input
								bind:value={editTitle}
								placeholder="Book title"
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
							/>
						</div>
						<div>
							<label class="block text-xs font-medium text-slate-500 mb-1">Author</label>
							<input
								bind:value={editAuthor}
								placeholder="Author"
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
							/>
						</div>
						<div>
							<label class="block text-xs font-medium text-slate-500 mb-1">ISBN</label>
							<input
								bind:value={editIsbn}
								placeholder="ISBN"
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
							/>
						</div>
						<div>
							<label class="block text-xs font-medium text-slate-500 mb-1">Cover URL</label>
							<input
								bind:value={editCoverUrl}
								placeholder="https://..."
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
							/>
						</div>
						<div>
							<label class="block text-xs font-medium text-slate-500 mb-1">Description</label>
							<textarea
								bind:value={editDescription}
								placeholder="Description..."
								rows="4"
								class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 resize-none"
							></textarea>
						</div>
					</div>

					<div class="flex gap-2 pt-2">
						<button
							onclick={cancelEdit}
							class="flex-1 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
						>
							Cancel
						</button>
						<button
							onclick={saveEdit}
							disabled={saving}
							class="flex-1 py-2 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50"
						>
							{saving ? 'Saving...' : 'Save'}
						</button>
					</div>
				{:else}
					<div class="flex gap-4">
						{#if book.coverUrl}
							<img src={book.coverUrl} alt="cover" class="w-24 h-36 object-cover rounded-lg shadow-sm flex-shrink-0" />
						{:else}
							<div class="w-24 h-36 bg-slate-100 rounded-lg flex items-center justify-center flex-shrink-0">
								<svg class="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
								</svg>
							</div>
						{/if}
						<div class="min-w-0">
							<h3 class="font-semibold text-slate-800 leading-tight">{book.title || book.filename}</h3>
							<p class="text-sm text-slate-500 mt-0.5">{book.author || 'Unknown author'}</p>
							<div class="flex flex-wrap gap-1.5 mt-2">
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">{book.format?.split('/').pop() || 'unknown'}</span>
								<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{fmtSize(book.size)}</span>
								{#if book.isbn}
									<span class="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">ISBN: {book.isbn}</span>
								{/if}
							</div>
						</div>
					</div>

					{#if book.description}
						<p class="text-sm text-slate-600 leading-relaxed">{book.description}</p>
					{/if}

					<div class="flex gap-2 pt-2">
						<button
							onclick={startEdit}
							class="flex-1 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
						>
							Edit
						</button>
						<button
							onclick={handleRefresh}
							disabled={refreshing}
							class="flex-1 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
						>
							{refreshing ? 'Refreshing...' : 'Refresh metadata'}
						</button>
					</div>
					<div class="flex gap-2">
						<button
							onclick={handleDelete}
							disabled={deleting}
							class="w-full py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
						>
							{deleting ? 'Deleting...' : 'Delete'}
						</button>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}
