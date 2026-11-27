import math

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    return TestClient(create_app(weights_dir=tmp_path_factory.mktemp("w")))


def test_health_and_meta(client):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["live_available"] is False and h["replay_videos"] == 10616
    m = client.get("/api/meta").json()
    assert m["dataset"]["n"] == 6529 and m["dataset"]["counts"]["test/real"] == 178


def test_static_index_and_assets(client):
    r = client.get("/")
    assert r.status_code == 200 and "VeriCall" in r.text
    for p in ("/static/css/app.css", "/static/js/app.js"):
        assert client.get(p).status_code == 200, p


def test_results_endpoints_shape(client):
    rb = client.get("/api/robustness").json()
    assert set(rb["robust"]) == {"effb0-std", "effb0-vc", "mbv3-std", "mbv3-vc"}
    assert len(rb["conditions"]) == 7
    assert len(client.get("/api/runs").json()) == 12
    lat = client.get("/api/latency").json()
    assert "mobilenet_v3_large" in lat["local_cpu"]["models"]


def test_replay_list_trace_and_filters(client):
    r = client.get("/api/replay/videos", params={"cfg": "mbv3-vc", "cond": "orig", "label": 0, "limit": 5}).json()
    assert r["total"] == 178 and len(r["videos"]) == 5 and all(v["label"] == 0 for v in r["videos"])
    vid = r["videos"][0]["id"]
    tr = client.get("/api/replay/trace", params={"cfg": "mbv3-vc", "cond": "orig", "vid": vid}).json()
    n = len(tr["t"])
    assert n == len(tr["z"]) == len(tr["cusum"]) == len(tr["win_mean"]) == len(tr["p"]) and n > 10
    assert set(tr["alarm_t"]) == {"frame", "window2s", "cusum"}
    assert all(0 <= p <= 1 for p in tr["p"])


@pytest.mark.parametrize("params,code", [
    ({"cfg": "nope"}, 404), ({"cfg": "mbv3-vc", "cond": "nope"}, 404),
    ({"cfg": "mbv3-vc", "cond": "orig", "label": 5}, 422), ({"cfg": "mbv3-vc", "cond": "orig", "limit": 0}, 422),
])
def test_replay_list_errors(client, params, code):
    assert client.get("/api/replay/videos", params=params).status_code == code


def test_trace_unknown_video_and_bad_policy(client):
    assert client.get("/api/replay/trace", params={"cfg": "mbv3-vc", "vid": "zzz"}).status_code == 404
    assert client.get("/api/replay/evaluate", params={"cfg": "mbv3-vc", "policy": "x"}).status_code == 422


def test_json_never_contains_nan(client):
    # a channel/policy where no fake is detected has median_t = None -> must serialise as null, not NaN
    for cond in ("orig", "lowlight_h264_360p_400k"):
        for pol in ("frame", "window2s", "cusum"):
            r = client.get("/api/replay/evaluate", params={"cfg": "effb0-std", "cond": cond, "policy": pol})
            assert r.status_code == 200 and "NaN" not in r.text
    assert "NaN" not in client.get("/api/robustness").text


def test_replay_evaluate_reproduces_paper_e3_numbers(client):
    """The server-side replay of the stored logits must agree with the Colab E3 statistics (seed 0)."""
    rb = client.get("/api/robustness").json()["robust"]
    for cfg in rb:
        for cond in rb[cfg]:
            for pol in ("frame", "window2s", "cusum"):
                ref = rb[cfg][cond]["policies"][pol]
                got = client.get("/api/replay/evaluate", params={"cfg": cfg, "cond": cond, "policy": pol}).json()
                assert got["det_rate"] == pytest.approx(ref["det_rate"]["values"][0], abs=0.01), (cfg, cond, pol)
                assert got["far"] == pytest.approx(ref["far"]["values"][0], abs=0.01), (cfg, cond, pol)


def test_headline_numbers_match_paper(client):
    rb = client.get("/api/robustness").json()
    g = rb["gains"]["mbv3|lowlight_h264_360p_400k"]
    assert round(g["mean_diff"] * 100, 1) == 7.0 and g["welch_p"] < 0.01
    assert 99.8 < rb["robust"]["mbv3-std"]["orig"]["auc"]["mean"] * 100 < 100


def test_live_endpoints_report_missing_weights(client):
    st = client.get("/api/live/status").json()
    assert st["available"] is False and "weights" in st["message"].lower()
    r = client.post("/api/live/image", data={"run": "mobilenet_v3_large__vc__s0"}, files={"file": ("a.png", b"x", "image/png")})
    assert r.status_code == 503
    with client.websocket_connect("/ws/live?run=mobilenet_v3_large__vc__s0") as ws:
        assert ws.receive_json()["type"] == "error"
