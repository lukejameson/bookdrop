/// <reference types="@sveltejs/kit" />

declare global {
	namespace App {
		interface Locals {
			user: { username: string } | null;
		}
		interface PageData {
			user: { username: string } | null;
		}
		// interface Error {}
		// interface Platform {}
	}
}

export {};
