<script lang="ts">
	let username = $state('');
	let password = $state('');
	let errorMsg = $state('');
	let loading = $state(false);

	async function login(e: Event) {
		e.preventDefault();
		errorMsg = '';
		loading = true;

		try {
			const res = await fetch('/api/auth/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ username, password })
			});

			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error(data.message || 'Login failed');
			}

			window.location.href = '/';
		} catch (err: any) {
			errorMsg = err.message || 'Login failed';
		} finally {
			loading = false;
		}
	}
</script>

<div class="min-h-screen flex items-center justify-center bg-slate-50 px-4">
	<form onsubmit={login} class="w-full max-w-sm bg-white rounded-xl shadow-lg p-6 space-y-5">
		<div class="text-center">
			<h1 class="text-2xl font-bold text-cyan-700">BookDrop</h1>
			<p class="text-slate-500 text-sm mt-1">Sign in to your library</p>
		</div>

		<div class="space-y-3">
			<div>
				<label for="user" class="block text-sm font-medium text-slate-700 mb-1">Username</label>
				<input
					id="user"
					type="text"
					bind:value={username}
					required
					autocomplete="username"
					autocapitalize="none"
					class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
				/>
			</div>
			<div>
				<label for="pass" class="block text-sm font-medium text-slate-700 mb-1">Password</label>
				<input
					id="pass"
					type="password"
					bind:value={password}
					required
					autocomplete="current-password"
					class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
				/>
			</div>
		</div>

		{#if errorMsg}
			<p class="text-red-600 text-sm text-center">{errorMsg}</p>
		{/if}

		<button
			type="submit"
			disabled={loading}
			class="w-full bg-cyan-600 hover:bg-cyan-700 disabled:bg-cyan-400 text-white font-medium py-2.5 rounded-lg transition-colors"
		>
			{loading ? 'Signing in...' : 'Sign in'}
		</button>
	</form>
</div>
