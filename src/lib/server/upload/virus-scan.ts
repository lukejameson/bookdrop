import { createConnection } from 'node:net';

const CLAMAV_HOST = process.env.CLAMAV_HOST || 'localhost';
const CLAMAV_PORT = parseInt(process.env.CLAMAV_PORT || '3310', 10);

export function scanFile(buffer: Buffer): Promise<{ clean: boolean; signature?: string }> {
	return new Promise((resolve, reject) => {
		const client = createConnection({ host: CLAMAV_HOST, port: CLAMAV_PORT, timeout: 10000 }, () => {
			const command = Buffer.from('zINSTREAM\0');
			client.write(command);

			const sizeBuf = Buffer.alloc(4);
			sizeBuf.writeUInt32BE(buffer.length, 0);
			client.write(sizeBuf);
			client.write(buffer);

			const endBuf = Buffer.alloc(4, 0);
			client.write(endBuf);
		});

		let response = '';
		client.on('data', (data) => {
			response += data.toString();
		});

		client.on('end', () => {
			if (response.includes('OK') && !response.includes('FOUND')) {
				resolve({ clean: true });
			} else {
				const match = response.match(/FOUND:\s*(.+)/);
				resolve({
					clean: false,
					signature: match ? match[1].trim() : 'Unknown malware'
				});
			}
		});

		client.on('error', (err) => {
			reject(new Error(`ClamAV connection failed: ${err.message}`));
		});

		client.setTimeout(60000, () => {
			client.destroy();
			reject(new Error('ClamAV scan timed out'));
		});
	});
}
