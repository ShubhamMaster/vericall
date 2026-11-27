Put the trained weights here (not bundled with the results zip):

    mobilenet_v3_large__vc__s0.pt      <- from Google Drive: MyDrive/VeriCall/weights/
    mobilenet_v3_large__std__s0.pt
    efficientnet_b0__vc__s0.pt
    efficientnet_b0__std__s0.pt
    face_detection_yunet_2023mar.onnx  <- optional, the face detector used in the paper

File names are the run names of the research project (<backbone>__<std|vc>__s<seed>.pt). The frozen alarm
parameters of all 12 runs are already built into the app. Then press "Check again" on the Live page.

Optional second detector (AI-generated / animated video), a third-party model that is NOT part of the paper.
It is SWITCHED OFF by default because it failed a local false-alarm check (see README.md); start the server with
VERICALL_SECOND=1 to try it:

    python tools/get_second_detector.py     -> weights/general_detector/  (about 372 MB, Ateeqq/ai-vs-human-image-detector, Apache-2.0)
