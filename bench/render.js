'use strict';
/* render.js - a stand-in for the car's drawing service on a local socket. It takes the app's messages exactly as the
 * service does (same framing, same order), checks them (scene.js) and hands the accepted ones to the page, which
 * draws them. It also plays the map: whether Maps on cluster is there, and whether the phone's map shows.
 *
 *   const r = new Render(socketPath, statusFile);
 *   r.on('op', (message) => ...)       accepted, with .now
 *   r.on('reset', () => ...)           a new connection: everything the app had made is gone
 *   r.on('refused', (op, reason) => ...)
 *   r.real = '/path/of/a/socket'       the car's own service (cluster-render's test/host_service.cpp, built on this computer)
 *                                      gets every message too; r.on('real', (event) => ...) is what it answers */
const net = require('net');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const Scene = require('./scene');

const HELLO = { ev: 'hello', proto: 1, backend: 'id7', targets: 'map:1088x480,panel:1920x720,hud:800x480', repeat: 1, text: 1, values: 1, curves: 1, cutout: 1, canvas: 1,
  render_state: 1, samplers: 1, host_layers: 1, host_hide: 1, host_layout: 1, host_card: 1, others_fps: 1 };

class Render extends EventEmitter {
  constructor(socket, statusFile) {
    super();
    this.socket = socket; this.statusFile = statusFile;
    this.scene = new Scene(); this.pixels = new Map(); this.client = null; this.hello = Object.assign({}, HELLO);
    this.quarantine = false; this.told = null; this.uploads = 0; this.others = {}; this.app = '';
    this.map = { tool: true, picture: false };          // tool: Maps on cluster runs; picture: the phone sends a map
    this.stats = { messages: 0, bytes: 0, ops: {} };
    try { fs.unlinkSync(socket); } catch (e) { /* none */ }
    this.server = net.createServer((s) => this._client(s));
    this.server.listen(socket);
    this.timer = setInterval(() => this._second(), 1000);
  }

  close() { clearInterval(this.timer); this.server.close(); if (this.client) this.client.destroy(); try { fs.unlinkSync(this.socket); } catch (e) { /* gone */ } }
  /** The service goes away and comes back, as after a crash of it. */
  restart(ms) {
    if (this.client) this.client.destroy();
    this.server.close(); try { fs.unlinkSync(this.socket); } catch (e) { /* gone */ }
    setTimeout(() => { this.server = net.createServer((s) => this._client(s)); this.server.listen(this.socket); }, ms || 3000);
  }

  _client(s) {
    if (this.client) this.client.destroy();
    this.client = s; this._reset(); const twin = this.real ? this._twin() : null;
    let buf = Buffer.alloc(0);
    s.on('error', () => {});
    s.on('close', () => { if (twin) twin.destroy(); if (this.client === s) { this.client = null; this._reset(); } });
    s.on('data', (d) => {
      this.stats.bytes += d.length; if (twin && !twin.destroyed) twin.write(d);
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      let o = 0;
      while (buf.length - o >= 5) {
        const len = buf.readUInt32LE(o);
        if (len < 1 || len > 5529664) { this.emit('refused', 'frame', 'a message of ' + len + ' bytes: the connection is closed'); s.destroy(); return; }
        if (buf.length - o < 4 + len) break;
        this._message(buf[o + 4], buf.slice(o + 5, o + 4 + len));
        o += 4 + len;
      }
      buf = Buffer.from(buf.slice(o));
    });
  }
  _twin() {
    const t = net.connect(this.real); let buf = Buffer.alloc(0); this.twin = t;
    t.on('error', (e) => this.emit('real', { ev: 'gone', reason: String(e) }));
    t.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 5) { const n = buf.readUInt32LE(0); if (buf.length < 4 + n) break; if (buf[4] === 0x4a) { try { this.emit('real', JSON.parse(buf.slice(5, 4 + n).toString('utf8'))); } catch (e) { this.emit('real', { ev: 'unreadable', reason: String(e) }); } } buf = buf.slice(4 + n); }
    });
    return t;
  }
  /** asks the real service for its own account of what it holds; it comes as a 'real' event with ev 'status' */
  askReal() { if (!this.twin || this.twin.destroyed) return; const b = Buffer.from('{"op":"status"}'), h = Buffer.alloc(5); h.writeUInt32LE(b.length + 1, 0); h[4] = 0x4a; this.twin.write(Buffer.concat([h, b])); }
  _reset() { this.scene = new Scene(); this.pixels.clear(); this.told = null; this.emit('reset'); }

  send(o) {
    if (!this.client) return;
    const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(5);
    h.writeUInt32LE(b.length + 1, 0); h[4] = 0x4a;
    this.client.write(Buffer.concat([h, b]));
  }
  _refuse(m, reason) { this.emit('refused', m.op + (m.ref ? ' ' + m.ref : ''), reason, m); this.send({ ev: 'error', op: m.op, ref: m.ref || 0, reason, target: m.target, into: m.into }); }

  _message(type, body) {
    this.stats.messages++;
    if (type === 0x46) return this._frame(body);
    if (type !== 0x4a) return this.emit('refused', 'message', 'type ' + type + ' is not known to the bench');
    let m; try { m = JSON.parse(body.toString('utf8')); } catch (e) { return this.emit('refused', 'json', String(e)); }
    this.stats.ops[m.op] = (this.stats.ops[m.op] || 0) + 1;
    if (m.op === 'hello') {
      if (this.quarantine) return this.send({ ev: 'quarantine', reason: 'the display restarted twice right after this app drew' });
      this.emit('log', 'connected: ' + m.app); this.app = m.app;
      return this.send(this.hello);
    }
    if (this.quarantine) return;
    if (m.op === 'status') {      // the lines of the service's own account that a theme can use, and the layers of other apps: r.others = { name: how many }
      const L = []; this.scene.items.forEach((l, ref) => { if (l.type === 'layer') L.push('layer ' + ref + ' ' + l.kind + ' of ' + this.app + ' on ' + l.target + ', ' + (l.class || 'content') + ' z ' + (l.z || 0) + ': ' + (l.visible ? 'shown' : 'hidden')); });
      Object.keys(this.others).forEach((n) => { for (let i = 0; i < this.others[n]; i++) L.push('layer ' + (900 + i) + ' effect of ' + n + ' on panel, content z ' + i + ': shown'); });
      return this.send({ ev: 'status', text: L.join('\n') + '\n' });
    }
    if ((m.op === 'font' || m.op === 'text' || (m.op === 'layer' && m.kind === 'text')) && !this.hello.text) return this._refuse(m, 'unknown op');
    if ((m.op === 'value' || m.op === 'link') && !this.hello.values) return this._refuse(m, 'unknown op');
    const now = Date.now(), why = this.scene.apply(m, now);
    if (why) { this._refuse(m, why); if (m.op === 'host') this.scene.apply({ op: 'unhost', target: m.target }); return; }
    if (m.op === 'drop') this.pixels.delete(m.ref);
    m.now = now;
    this.emit('op', m);
    if (m.op === 'layer') this.send({ ev: 'layer', ref: m.ref, state: this.scene.items.get(m.ref).visible ? 'shown' : 'hidden', reason: '' });
    this._hosting();
  }
  _frame(b) {
    const ref = b.readUInt32LE(0), n = b.readUInt16LE(12), rects = [];
    let o = 14;
    for (let i = 0; i < n; i++, o += 8) rects.push({ x: b.readUInt16LE(o), y: b.readUInt16LE(o + 2), w: b.readUInt16LE(o + 4), h: b.readUInt16LE(o + 6) });
    const px = b.slice(o), why = this.scene.frame(ref, rects, px.length);
    if (why) return this._refuse({ op: 'frame', ref }, why);
    this.uploads += px.length;
    const a = this.scene.items.get(ref), w = a.w || a.iw, per = a.type === 'asset' ? a.bytes / (a.w * a.h) : 4;
    if (!rects.length) this.pixels.set(ref, Buffer.from(px));
    else {
      const all = this.pixels.get(ref) || Buffer.alloc(a.bytes); let p = 0;
      for (const r of rects) for (let y = 0; y < r.h; y++, p += r.w * per) px.copy(all, ((r.y + y) * w + r.x) * per, p, p + r.w * per);
      this.pixels.set(ref, all);
    }
    this.emit('op', { op: 'pixels', ref, version: a.version, now: Date.now() });
  }

  /* the hosted map: told to the app when it changes, and served by the pretend Maps on cluster */
  _hosting() {
    const h = this.scene.hosting('map'), s = h ? h.state + '|' + h.reason : '';
    if (s !== this.told) {
      this.told = s;
      if (h) this.send({ ev: 'hosting', target: 'map', into: this.scene.hosts.map.into, state: h.state, reason: h.reason, by: '' });
      const live = h && h.state === 'live', g = this.scene.hosts.map || {};
      this.send(Object.assign({ ev: 'host', target: 'map', into: live ? g.into : '' }, live ? { shown: g.shown, x: g.x, y: g.y, w: g.w, h: g.h, src_x: 0, src_y: 0, src_w: 1088, src_h: 480, layout: g.layout } : {}));
      this._status();
    }
  }
  setMap(o) { Object.assign(this.map, o); this._status(); this.emit('map', this.map); }
  mapShown() { const h = this.scene.hosting('map'); return !!(h && h.state === 'live' && this.map.tool && this.map.picture && !this.map.bmwRoute); }
  _status() {
    if (!this.statusFile) return;
    if (!this.map.tool) { try { fs.unlinkSync(this.statusFile); } catch (e) { /* none */ } return; }
    // the lines Maps on cluster writes once a second (its src/main.cpp status_line, src/map_feed.cpp), the ones a theme can use
    const on = this.mapShown(), s = Object.assign({ ev: 'status', state: !this.map.picture || this.map.bmwRoute ? 'idle' : on ? 'showing' : 'starting', target: on ? 'panel' : '', page: on ? 'map — 30 frames/s (bench)' : 'bench',
      reason: this.map.picture ? '' : 'waiting for the map', cluster: 1, hud: 0, hud_state: 'off' }, this.map.bmwRoute ? { bmw_route: 1 } : {}, this.map.blocked ? { turn_card_blocked: this.map.blocked } : {}, on ? { hosted: 1 } : {});
    fs.writeFileSync(this.statusFile + '.tmp', JSON.stringify(s) + '\n'); fs.renameSync(this.statusFile + '.tmp', this.statusFile);
  }
  _second() {
    const s = this.stats; this.stats = { messages: 0, bytes: 0, ops: {} };
    this._status();
    this.emit('stats', { connected: !!this.client, messages: s.messages, bytes: s.bytes, ops: s.ops, layers: this.scene.count('layer'), shown: this.scene.stack('panel').length, assets: this.scene.count('asset'),
      fonts: this.scene.count('font'), values: this.scene.count('value'), memory: this.scene.memory(), map: this.mapShown() });
  }
}

module.exports = { Render, HELLO };
