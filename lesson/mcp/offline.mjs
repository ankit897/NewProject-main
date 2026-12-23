/**
 * Test preload for the lesson server: turns off every way to reach a network, so the
 * resource checks run with the network disabled for the server process.
 */
import dns from 'node:dns';
import net from 'node:net';

const refuse = () => { throw new Error('Network access is disabled for the lesson server.'); };
net.Socket.prototype.connect = refuse;
net.connect = refuse;
net.createConnection = refuse;
dns.lookup = refuse;
globalThis.fetch = refuse;
globalThis.WebSocket = undefined;
