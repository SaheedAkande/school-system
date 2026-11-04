// An error that carries an HTTP status code
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
