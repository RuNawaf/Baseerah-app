import { AppError } from '../errors/AppError.js';

export function createScanController(scanService) {
  return {
    async create(req, res) {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new AppError('INVALID_REQUEST');
      }
      const { url, aiKey } = req.body;
      if (url !== undefined && typeof url !== 'string') throw new AppError('INVALID_REQUEST');
      if (aiKey !== undefined && aiKey !== null && typeof aiKey !== 'string') throw new AppError('INVALID_REQUEST');

      // aiKey: an optional Anthropic API key from the person scanning, used for this scan only (never stored or logged).
      const scan = await scanService.startScan(url, { aiKey });
      res.status(202).location(`/api/scans/${scan.scanId}`).json(scan);
    },

    show(req, res) {
      res.json(scanService.getScan(req.params.scanId));
    },
  };
}