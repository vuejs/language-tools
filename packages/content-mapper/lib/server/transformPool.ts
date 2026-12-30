import { type ChildProcessByStdio, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import type { Readable, Writable } from 'node:stream';
import { readMessages, writeMessage } from './messages.js';

/** A `transform` request: the project that it is of, and the message as the host sent it. */
interface Job {
	projectHandle: string;
	body: Uint8Array;
	/** Transforms the file in this process. */
	run: () => void;
}

interface PoolWorker {
	process: ChildProcessByStdio<Writable, Readable, null>;
	/** Whether it answered the first message. */
	ready: boolean;
	projects: Set<string>;
	/** The messages that it has not answered, in order: a job, or nothing for one whose answer the host has already. */
	sent: (Job | undefined)[];
}

const workerFlag = '--worker';
/** Whether this process is a worker of another one, which takes its first answer to mean that it is ready. */
export const isWorker = process.argv.includes(workerFlag);
/**
 * A worker loads the mapper and starts a parser, and its first hundred files take twice the time of later ones, until
 * the engine has optimized the code: only this many files that wait start one. With two workers `tsc` on 700 files
 * takes 8 to 16 % less time and 6 to 11 % more memory; on 400 files it takes 7 to 14 % less, for a third more memory.
 */
const jobsPerWorker = 300;
/** More than half of the processors cost processor time and memory, and transform no faster. */
const maxWorkers = Math.min(4, Math.floor(availableParallelism() / 2));
/** With one more file at hand a worker does not wait for this process between two files. */
const maxSentJobs = 2;
/** Workers hold the modules of the mapper and a parser each: they end when no request came for this long. */
const maxIdleTime = 1000;

/**
 * Answers `transform` requests: here, one after another, and while many wait, as when the host opens a project, in
 * worker processes. A worker is this program again, connected to this process as this one is to the host, which passes
 * the messages of the host on to it as they are.
 */
export function createTransformPool(writeAnswer: (body: Uint8Array) => void) {
	const queue: Job[] = [];
	const workers = new Set<PoolWorker>();
	/** The messages that a worker gets before a file: the first one of the host, and the one that opened each project. */
	const openings = new Map<string, Uint8Array>();
	let initialization: Uint8Array | undefined;
	let limit = isWorker ? 0 : maxWorkers;
	let scheduled = false;
	let idle: NodeJS.Timeout | undefined;

	function schedule() {
		for (const worker of workers) {
			while (worker.ready && queue.length && worker.sent.length < maxSentJobs) {
				const job = queue.shift()!;
				const opening = openings.get(job.projectHandle);
				if (opening && !worker.projects.has(job.projectHandle)) {
					worker.projects.add(job.projectHandle);
					send(worker, opening);
				}
				send(worker, job.body, job);
			}
		}
		const wanted = Math.min(limit, Math.floor(queue.length / jobsPerWorker));
		// one alone would do the work of this process, no faster
		while (wanted > 1 && workers.size < wanted) {
			start();
		}
		// This process takes the files until a worker is up. From then on it only hands them out, which each answer of a
		// worker continues, and is free to do so at once.
		if (queue.length && !scheduled && ![...workers].some(({ ready }) => ready)) {
			scheduled = true;
			// after the messages that already arrived, which tell how many wait
			setImmediate(() => {
				scheduled = false;
				if (![...workers].some(({ ready }) => ready)) {
					queue.shift()?.run();
				}
				schedule();
			});
		}
	}

	function send(worker: PoolWorker, body: Uint8Array, job?: Job) {
		worker.sent.push(job);
		writeMessage(worker.process.stdin, body);
	}

	function start() {
		const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, workerFlag], {
			stdio: ['pipe', 'pipe', 'inherit'],
			windowsHide: true,
		});
		const worker: PoolWorker = { process: child, ready: false, projects: new Set(), sent: [] };
		workers.add(worker);
		// the host ends this process by closing its connection, and with it those of the workers
		child.unref();
		(child.stdin as Writable & { unref(): void }).unref();
		(child.stdout as Readable & { unref(): void }).unref();

		readMessages(child.stdout, body => {
			worker.ready = true;
			if (worker.sent.shift()) {
				writeAnswer(body);
			}
			schedule();
			clearTimeout(idle);
			idle = setTimeout(endWorkers, maxIdleTime).unref();
		}, onEnd);
		child.stdin.on('error', onEnd);
		child.on('error', onEnd);
		child.on('close', onEnd);
		send(worker, initialization!);

		/** A worker that ended by itself: what it had is answered here, as everything after it. */
		function onEnd() {
			if (workers.delete(worker)) {
				limit = 0;
				queue.unshift(...worker.sent.filter(job => job !== undefined));
				child.kill();
				schedule();
			}
		}
	}

	function endWorkers() {
		if (![...workers].some(({ sent }) => sent.length)) {
			for (const worker of workers) {
				workers.delete(worker);
				worker.process.stdin.end();
			}
		}
	}

	return {
		initialize(body: Uint8Array) {
			initialization = body;
		},
		openProject(projectHandle: string, body: Uint8Array) {
			openings.set(projectHandle, body);
			for (const { projects } of workers) {
				projects.delete(projectHandle);
			}
		},
		/** What waits is answered first, with the project still open. */
		closeProject(projectHandle: string, body: Uint8Array) {
			for (const job of queue.splice(0)) {
				job.run();
			}
			openings.delete(projectHandle);
			for (const worker of workers) {
				if (worker.projects.delete(projectHandle)) {
					send(worker, body);
				}
			}
		},
		transform(job: Job) {
			if (!limit) {
				// in order with the other messages, by which the process that started this one tells the answers apart
				job.run();
				return;
			}
			queue.push(job);
			schedule();
		},
	};
}
