// XMLHttpRequest JSON helper (Safari 9 has no fetch).

export interface HttpError {
  status: number;
}

export function getJSON(url: string, cb: (err: HttpError | null, data?: any) => void): void {
  var x = new XMLHttpRequest();
  var done = false;
  function finish(err: HttpError | null, data?: any) {
    if (done) return;
    done = true;
    cb(err, data);
  }
  x.open('GET', url, true);
  x.timeout = 15000;
  x.onreadystatechange = function () {
    if (x.readyState !== 4) return;
    if (x.status >= 200 && x.status < 300) {
      try {
        finish(null, JSON.parse(x.responseText));
      } catch (e) {
        finish({ status: 0 });
      }
    } else {
      finish({ status: x.status });
    }
  };
  x.ontimeout = function () {
    finish({ status: 0 });
  };
  x.onerror = function () {
    finish({ status: 0 });
  };
  x.send();
}
