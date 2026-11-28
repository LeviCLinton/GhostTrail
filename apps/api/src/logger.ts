import pino from 'pino';
export const REDACT = ['req.headers.authorization','req.headers.cookie','req.headers["set-cookie"]','req.body','req.query','req.url','req.remoteAddress',
  'res.headers["set-cookie"]','*.email','*.ip','*.token','*.password','*.authKey','*.ciphertext','*.iv','email','ip','token','password','authKey','err.config','err.request'];
export const buildLogger = (dest?: pino.DestinationStream) =>
  pino({ level: process.env.LOG_LEVEL ?? 'info', redact: { paths: REDACT, censor: '[redacted]' },
    serializers: { err: (e: Error) => ({ type: e?.name }) } }, dest); // never log message/stack: may echo payloads
