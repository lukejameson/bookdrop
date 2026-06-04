<script lang="ts">
	let {
		onAddBook,
		onSearchSubmit
	}: {
		onAddBook: () => void;
		onSearchSubmit?: (query: string) => void;
	} = $props();

	let searchOpen = $state(false);
	let searchQuery = $state('');
	let searchInputRef: HTMLInputElement;

	$effect(() => {
		if (searchOpen && searchInputRef) {
			searchInputRef.focus();
		}
	});

	function toggleSearch() {
		if (searchOpen) {
			searchOpen = false;
			searchQuery = '';
		} else {
			searchOpen = true;
		}
	}

	function submitSearch() {
		const q = searchQuery.trim();
		if (!q) return;
		searchOpen = false;
		searchQuery = '';
		onSearchSubmit?.(q);
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter') submitSearch();
		if (e.key === 'Escape') {
			searchOpen = false;
			searchQuery = '';
		}
	}

	const actions = [
		{
			label: 'Search',
			toggleSearch: true,
			icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>`
		},
		{
			label: 'Discover',
			href: '/discover',
			icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>`
		},
		{
			label: 'Add Book',
			action: () => onAddBook(),
			icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>`
		},
		{
			label: 'Library',
			href: '/library',
			icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/></svg>`
		}
	];
</script>

<div class="space-y-2">
	<div class="grid grid-cols-4 gap-2">
		{#each actions as a}
			{#if a.toggleSearch}
				<button
					onclick={toggleSearch}
					class="flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-cyan-300 active:scale-[0.97] transition-all duration-150"
					class:bg-cyan-50={searchOpen}
					class:border-cyan-400={searchOpen}
					class:text-cyan-700={searchOpen}
				>
					<span class="text-cyan-600">{@html a.icon}</span>
					<span class="text-[11px] font-medium text-slate-700">{a.label}</span>
				</button>
			{:else if a.href}
				<a
					href={a.href}
					class="flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-cyan-300 active:scale-[0.97] transition-all duration-150"
				>
					<span class="text-cyan-600">{@html a.icon}</span>
					<span class="text-[11px] font-medium text-slate-700">{a.label}</span>
				</a>
			{:else}
				<button
					onclick={a.action}
					class="flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-cyan-300 active:scale-[0.97] transition-all duration-150"
				>
					<span class="text-cyan-600">{@html a.icon}</span>
					<span class="text-[11px] font-medium text-slate-700">{a.label}</span>
				</button>
			{/if}
		{/each}
	</div>

	<!-- Search Input -->
	<div
		class="overflow-hidden transition-all duration-300 ease-out"
		style="max-height: {searchOpen ? '120px' : '0px'}; opacity: {searchOpen ? 1 : 0};"
	>
		<div class="flex gap-2 pt-1">
			<input
				bind:this={searchInputRef}
				bind:value={searchQuery}
				type="text"
				placeholder="Search for new books..."
				class="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500"
				onkeydown={handleKeyDown}
			/>
			<button
				onclick={submitSearch}
				disabled={!searchQuery.trim()}
				class="px-5 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
				</svg>
				Go
			</button>
		</div>
	</div>
</div>
