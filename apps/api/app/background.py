"""Small, bounded, process-local runner for private free-tier testing.

Not a durable queue: use one WSGI process, no preload. Host restarts can lose jobs.
"""
import atexit
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore, Event, Thread


class BackgroundServices:
    def __init__(self, logger, *, capacity=4, cleanup=None, interval=3600):
        self.logger = logger
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="toolkit-job")
        self.slots = BoundedSemaphore(capacity)
        self.stopped = Event()
        self.cleanup = cleanup
        self.interval = interval
        self.timer = None

    def submit(self, callback, *args):
        if self.stopped.is_set() or not self.slots.acquire(blocking=False):
            return False
        try:
            future = self.executor.submit(callback, *args)
            future.add_done_callback(self._finished)
            return True
        except RuntimeError:
            self.slots.release()
            return False

    def _finished(self, future):
        self.slots.release()
        if not future.cancelled() and future.exception() is not None:
            self.logger.error("In-process job failed; inspect run status")

    def start_cleanup(self):
        if self.cleanup and self.timer is None:
            self.timer = Thread(target=self._cleanup_loop, name="toolkit-cleanup", daemon=True)
            self.timer.start()
        atexit.register(self.stop)

    def _cleanup_loop(self):
        while not self.stopped.is_set():
            try:
                self.cleanup()
            except Exception:
                self.logger.warning("Scheduled cleanup failed; it will retry on the next interval")
            if self.stopped.wait(self.interval):
                return

    def stop(self):
        self.stopped.set()
        if self.timer:
            self.timer.join(timeout=5)
        self.executor.shutdown(wait=True, cancel_futures=True)
        atexit.unregister(self.stop)
