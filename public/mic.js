// Average into 16 kHz mono frames so a full table sends 10 packets per second per speaker.
class TableMic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Int16Array(1600)
    this.index = this.phase = this.sum = this.samples = 0
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      this.sum += sample
      this.samples++
      this.phase += 16000
      if (this.phase < sampleRate) continue
      this.phase -= sampleRate
      this.frame[this.index++] = Math.round(
        32767 * Math.max(-1, Math.min(1, this.sum / this.samples)),
      )
      this.sum = this.samples = 0
      if (this.index === 1600) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer])
        this.frame = new Int16Array(1600)
        this.index = 0
      }
    }
    return true
  }
}
registerProcessor('table-mic', TableMic)
