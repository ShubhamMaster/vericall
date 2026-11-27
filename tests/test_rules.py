import numpy as np
import pytest

from app import rules

PAR = {"frame": {"tau": 2.0}, "window2s": {"tau": 1.0}, "cusum": {"k": 0.5, "h": 3.0}}


def test_cusum_path_floor_and_accumulation():
    s = rules.cusum_path([-5, 1.5, 1.5, 1.5, -10, 2.0], k=0.5)
    assert np.allclose(s, [0, 1.0, 2.0, 3.0, 0.0, 1.5])


def test_first_alarm_each_policy():
    t = [0, 0.25, 0.5, 0.75, 1.0]
    z = [-3, -3, 2.5, 2.5, 2.5]
    assert rules.first_alarm(z, t, "frame", PAR) == 0.5
    assert rules.first_alarm(z, t, "cusum", PAR) == 0.75          # 2.0 + 2.0 = 4.0 >= 3
    assert rules.first_alarm([-3] * 5, t, "cusum", PAR) is None
    assert rules.first_alarm([], [], "frame", PAR) is None


def test_window_mean_uses_available_frames_at_start():
    w = rules.window_means([4, 4, 4, 0, 0, 0, 0, 0, 0, 0], win=8)
    assert w[0] == 4 and w[2] == 4 and w[3] == pytest.approx(3.0)


def test_unknown_policy_raises():
    with pytest.raises(ValueError):
        rules.first_alarm([1], [0], "bogus", PAR)


def test_stream_decider_alarm_and_window_reset():
    d = rules.StreamDecider(k=0.5, h=3.0, window_s=2.0)
    out = [d.update(t * 0.5, 2.0) for t in range(4)]       # t = 0 .. 1.5
    assert out[0]["alarm"] is False and out[1]["alarm"] is True and out[1]["alarm_t"] == 0.5   # S: 1.5, 3.0
    u = d.update(2.0, -9.0)                                  # window of 2 s closes with an alarm, state restarts
    assert u["closed_window"]["alarm"] is True and u["closed_window"]["frames"] == 4
    assert u["alarm"] is False and u["s"] == 0.0


def test_evaluate_counts():
    vids = [{"label": 1, "z": [3, 3, 3], "t": [0, 1, 2]}, {"label": 1, "z": [-3] * 3, "t": [0, 1, 2]},
            {"label": 0, "z": [-3] * 3, "t": [0, 1, 2]}, {"label": 0, "z": [5] * 3, "t": [0, 1, 2]}]
    r = rules.evaluate(vids, "frame", PAR)
    assert (r["tp"], r["fn"], r["fp"], r["tn"]) == (1, 1, 1, 1) and r["det_rate"] == 0.5 and r["far"] == 0.5
