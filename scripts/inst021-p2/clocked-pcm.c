/* Qualification-only ALSA capture endpoint. It never opens a physical device. */
#include <alsa/asoundlib.h>
#include <alsa/pcm_external.h>
#include <errno.h>
#include <poll.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/timerfd.h>
#include <time.h>
#include <unistd.h>

typedef struct {
    snd_pcm_ioplug_t io;
    int timer;
    uint64_t start_ns;
    uint64_t delivered;
    int running;
} clocked_pcm;

static uint64_t monotonic_ns(void) {
    struct timespec value;
    if (clock_gettime(CLOCK_MONOTONIC, &value) < 0) return 0;
    return (uint64_t)value.tv_sec * 1000000000u + (uint64_t)value.tv_nsec;
}

static int clocked_start(snd_pcm_ioplug_t *io) {
    clocked_pcm *pcm = io->private_data;
    const struct itimerspec timer = { .it_interval = { .tv_nsec = 5000000 }, .it_value = { .tv_nsec = 5000000 } };
    pcm->start_ns = monotonic_ns();
    if (!pcm->start_ns) return -EIO;
    if (timerfd_settime(pcm->timer, 0, &timer, NULL) < 0) return -errno;
    pcm->running = 1;
    return 0;
}

static int clocked_stop(snd_pcm_ioplug_t *io) {
    clocked_pcm *pcm = io->private_data;
    const struct itimerspec timer = {0};
    pcm->running = 0;
    return timerfd_settime(pcm->timer, 0, &timer, NULL) < 0 ? -errno : 0;
}

static int clocked_prepare(snd_pcm_ioplug_t *io) {
    clocked_pcm *pcm = io->private_data;
    pcm->delivered = 0;
    return 0;
}

static snd_pcm_sframes_t clocked_pointer(snd_pcm_ioplug_t *io) {
    clocked_pcm *pcm = io->private_data;
    if (!pcm->running) return 0;
    uint64_t now = monotonic_ns();
    if (!now || now < pcm->start_ns || !io->buffer_size) return -EIO;
    uint64_t elapsed = now - pcm->start_ns;
    uint64_t frames = elapsed / 1000000000u * io->rate + (elapsed % 1000000000u) * io->rate / 1000000000u;
    if (frames > pcm->delivered && frames - pcm->delivered > io->buffer_size) return -EPIPE;
    return (snd_pcm_sframes_t)(frames % io->buffer_size);
}

static snd_pcm_sframes_t clocked_transfer(snd_pcm_ioplug_t *io, const snd_pcm_channel_area_t *areas,
                                          snd_pcm_uframes_t offset, snd_pcm_uframes_t size) {
    clocked_pcm *pcm = io->private_data;
    for (snd_pcm_uframes_t frame = 0; frame < size; frame++) {
        uint64_t index = pcm->delivered + frame;
        for (unsigned int channel = 0; channel < io->channels; channel++) {
            uint64_t phase = channel ? (index * 7u) & 511u : index & 511u;
            int16_t sample = (int16_t)((int)phase * 32 - 8192);
            snd_pcm_uframes_t bit = areas[channel].first + (offset + frame) * areas[channel].step;
            if ((bit & 7u) || !areas[channel].addr) return -EINVAL;
            unsigned char *out = (unsigned char *)areas[channel].addr + bit / 8;
            out[0] = (unsigned char)((uint16_t)sample & 255u);
            out[1] = (unsigned char)((uint16_t)sample >> 8);
        }
    }
    pcm->delivered += size;
    return (snd_pcm_sframes_t)size;
}

static int clocked_revents(snd_pcm_ioplug_t *io, struct pollfd *pfds, unsigned int count, unsigned short *revents) {
    if (count != 1 || pfds[0].fd != ((clocked_pcm *)io->private_data)->timer) return -EINVAL;
    if (pfds[0].revents & (POLLERR | POLLHUP | POLLNVAL)) { *revents = POLLERR; return 0; }
    if (pfds[0].revents & POLLIN) {
        uint64_t ticks;
        ssize_t received = read(pfds[0].fd, &ticks, sizeof(ticks));
        if (received < 0 && errno != EAGAIN) return -errno;
        *revents = POLLIN;
    } else *revents = 0;
    return 0;
}

static int clocked_close(snd_pcm_ioplug_t *io) {
    clocked_pcm *pcm = io->private_data;
    close(pcm->timer);
    free(pcm);
    return 0;
}

static const snd_pcm_ioplug_callback_t callbacks = {
    .start = clocked_start, .stop = clocked_stop, .pointer = clocked_pointer,
    .prepare = clocked_prepare, .transfer = clocked_transfer, .poll_revents = clocked_revents, .close = clocked_close
};

SND_PCM_PLUGIN_DEFINE_FUNC(nvclock) {
    (void)root; (void)conf;
    if (stream != SND_PCM_STREAM_CAPTURE) return -EINVAL;
    clocked_pcm *pcm = calloc(1, sizeof(*pcm));
    if (!pcm) return -ENOMEM;
    pcm->timer = timerfd_create(CLOCK_MONOTONIC, TFD_CLOEXEC | TFD_NONBLOCK);
    if (pcm->timer < 0) { int error = -errno; free(pcm); return error; }
    pcm->io.version = SND_PCM_IOPLUG_VERSION;
    pcm->io.name = "Nodevision P2 clocked synthetic input";
    pcm->io.flags = SND_PCM_IOPLUG_FLAG_MONOTONIC;
    pcm->io.poll_fd = pcm->timer;
    pcm->io.poll_events = POLLIN;
    pcm->io.callback = &callbacks;
    pcm->io.private_data = pcm;
    int error = snd_pcm_ioplug_create(&pcm->io, name, stream, mode);
    if (error < 0) { close(pcm->timer); free(pcm); return error; }
    static const unsigned int access[] = { SND_PCM_ACCESS_RW_INTERLEAVED };
    static const unsigned int formats[] = { SND_PCM_FORMAT_S16_LE };
    if ((error = snd_pcm_ioplug_set_param_list(&pcm->io, SND_PCM_IOPLUG_HW_ACCESS, 1, access)) < 0 ||
        (error = snd_pcm_ioplug_set_param_list(&pcm->io, SND_PCM_IOPLUG_HW_FORMAT, 1, formats)) < 0 ||
        (error = snd_pcm_ioplug_set_param_minmax(&pcm->io, SND_PCM_IOPLUG_HW_CHANNELS, 1, 2)) < 0 ||
        (error = snd_pcm_ioplug_set_param_minmax(&pcm->io, SND_PCM_IOPLUG_HW_RATE, 48000, 48000)) < 0 ||
        (error = snd_pcm_ioplug_set_param_minmax(&pcm->io, SND_PCM_IOPLUG_HW_PERIOD_BYTES, 256, 65536)) < 0 ||
        (error = snd_pcm_ioplug_set_param_minmax(&pcm->io, SND_PCM_IOPLUG_HW_BUFFER_BYTES, 1024, 262144)) < 0 ||
        (error = snd_pcm_ioplug_set_param_minmax(&pcm->io, SND_PCM_IOPLUG_HW_PERIODS, 2, 64)) < 0) {
        snd_pcm_ioplug_delete(&pcm->io);
        return error;
    }
    *pcmp = pcm->io.pcm;
    return 0;
}
SND_PCM_PLUGIN_SYMBOL(nvclock);
