import { Injectable } from '@nestjs/common';

/** Injectable clock so freshness and hours can be tested deterministically. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
