"""Все измерения относятся к одному окну в 60 секунд."""
from math import sqrt

FIELDS = ("incoming", "outgoing", "size", "interval", "tcp")


def similarity(sample, reference):
    differences = []
    for field in FIELDS:
        a, b = sample[field], reference[field]
        # TCP задан в процентах. Для остальных признаков берём относительную разницу.
        scale = 100 if field == "tcp" else max(a, b, 1)
        differences.append((a - b) / scale)
    distance = sqrt(sum(d ** 2 for d in differences) / len(differences))
    return round(100 * (1 - distance), 2)


def rank(sample, references):
    best = {}
    for device_id, name, values in references:
        score = similarity(sample, values)
        if device_id not in best or score > best[device_id]["score"]:
            best[device_id] = dict(device_id=device_id, name=name, score=score)
    return sorted(best.values(), key=lambda row: (-row["score"], row["device_id"]))[:5]
