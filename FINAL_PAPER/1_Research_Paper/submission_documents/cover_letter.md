# Cover letter (draft - fill the bracketed parts)

Dear Editor,

We submit the manuscript "VeriCall: Toward Real-Time Deepfake Detection in Video Conferencing under Simulated
Call-Channel Degradations" for consideration in [journal / conference].

The paper asks how a lightweight, passive deepfake detector behaves when the video it sees has passed through a
call-like channel and when its decision thresholds are fixed beforehand, as they would be in use. We train two mobile
networks on Celeb-DF v2 and test them in-dataset at original quality and through six simulated channels built from
low-latency H.264 and VP8 encoders. The main result is a gap between ranking and decisions: the AUC stays high on
most channels, but alarms with frozen parameters miss most manipulated videos on a darkened, noisy channel while
raising almost no false alarms, and re-tuning the threshold repairs this only in part. We report this together with
the limits of the study: one dataset, simulated channels, three seeds, and a test list that overlaps with the
training data.

The manuscript is original, is not under consideration elsewhere, and all authors have approved it. Parts of the text
and of the experiment code were prepared with the assistance of an AI system; this is disclosed in the Acknowledgment.
The dataset is used under its terms, and no face-manipulation tool is released.

Authors: Aditya Dilip Chaudhari (adityachaudhari08746@gmail.com), Sami Arif Patel (samipatel5556@gmail.com), Pushkar Sachin Ingale (ingalepushkar1@gmail.com), Ghanshyam Uma Sahani (ghanshyamsahani755@gmail.com) and Umesh Pawar (umesh.pawar@sandipuniversity.edu.in), Department of Computer Science and Engineering, Sandip University, Nashik, India.
Corresponding author: [to be chosen by the team; guide: Dr. Umesh Pawar, umesh.pawar@sandipuniversity.edu.in]
