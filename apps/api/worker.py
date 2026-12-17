from redis import Redis
from rq import Queue, Worker

from app.config import Settings


if __name__ == "__main__":
    settings = Settings()
    settings.validate()
    worker = Worker([Queue("toolkit", connection=Redis.from_url(settings.redis_url))])
    worker.work()
