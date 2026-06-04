<script lang="ts">
	let {
		authors = [],
		subjects = [],
		series = [],
		selectedAuthorId = $bindable(''),
		selectedSubjectId = $bindable(''),
		selectedSeriesId = $bindable(''),
		selectedBinding = $bindable(''),
		selectedRatingMin = $bindable(0),
		onChange
	}: {
		authors: { id: string; name: string }[];
		subjects: { id: string; name: string }[];
		series: { id: string; name: string }[];
		selectedAuthorId?: string;
		selectedSubjectId?: string;
		selectedSeriesId?: string;
		selectedBinding?: string;
		selectedRatingMin?: number;
		onChange: () => void;
	} = $props();

	function clearFilters() {
		selectedAuthorId = '';
		selectedSubjectId = '';
		selectedSeriesId = '';
		selectedBinding = '';
		selectedRatingMin = 0;
		onChange();
	}

	const activeFilterCount = $derived(
		[selectedAuthorId, selectedSubjectId, selectedSeriesId, selectedBinding]
			.filter(Boolean).length + (selectedRatingMin > 0 ? 1 : 0)
	);
	const hasFilters = $derived(activeFilterCount > 0);

	const bindings = ['Hardcover', 'Paperback', 'eBook', 'Audiobook'];
	const ratings = [
		{ value: 0, label: 'Any rating' },
		{ value: 3, label: '★★★+' },
		{ value: 4, label: '★★★★+' },
		{ value: 4.5, label: '★★★★½+' }
	];
</script>

<div class="flex flex-wrap gap-2 items-center">
	{#if authors.length > 0}
		<select
			bind:value={selectedAuthorId}
			onchange={onChange}
			class="text-sm rounded-lg border border-slate-300 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
		>
			<option value="">All Authors</option>
			{#each authors as a}
				<option value={a.id}>{a.name}</option>
			{/each}
		</select>
	{/if}

	{#if subjects.length > 0}
		<select
			bind:value={selectedSubjectId}
			onchange={onChange}
			class="text-sm rounded-lg border border-slate-300 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
		>
			<option value="">All Genres</option>
			{#each subjects as s}
				<option value={s.id}>{s.name}</option>
			{/each}
		</select>
	{/if}

	{#if series.length > 0}
		<select
			bind:value={selectedSeriesId}
			onchange={onChange}
			class="text-sm rounded-lg border border-slate-300 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
		>
			<option value="">All Series</option>
			{#each series as s}
				<option value={s.id}>{s.name}</option>
			{/each}
		</select>
	{/if}

	<select
		bind:value={selectedBinding}
		onchange={onChange}
		class="text-sm rounded-lg border border-slate-300 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
	>
		<option value="">Any Binding</option>
		{#each bindings as b}
			<option value={b}>{b}</option>
		{/each}
	</select>

	<select
		bind:value={selectedRatingMin}
		onchange={onChange}
		class="text-sm rounded-lg border border-slate-300 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
	>
		{#each ratings as r}
			<option value={r.value}>{r.label}</option>
		{/each}
	</select>

	{#if hasFilters}
		<button
			onclick={clearFilters}
			class="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-700 hover:text-cyan-800 bg-cyan-50 hover:bg-cyan-100 px-3 py-1.5 rounded-full transition-colors"
		>
			Clear {activeFilterCount} filter{activeFilterCount > 1 ? 's' : ''}
			<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
			</svg>
		</button>
	{/if}
</div>
