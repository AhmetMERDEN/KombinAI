// #81 ölçümü, aday seçimi değişmeden önce kaydedildi.
export const previousShortlists = {
  "empty": 3,
  "mean": 0.7166666666666666,
  "rows": [
    {
      "name": "empty",
      "recall": null,
      "reference": [],
      "shortlist": "",
    },
    {
      "name": "missing bottom",
      "recall": null,
      "reference": [],
      "shortlist": "",
    },
    {
      "name": "deleted anchor",
      "recall": null,
      "reference": [],
      "shortlist": "",
    },
    {
      "name": "minimal pair",
      "recall": 1,
      "reference": [
        "bottom01|top01",
      ],
      "shortlist": "top01+bottom01",
    },
    {
      "name": "single dress",
      "recall": 1,
      "reference": [
        "one_piece01",
      ],
      "shortlist": "one_piece01",
    },
    {
      "name": "two dresses",
      "recall": 1,
      "reference": [
        "one_piece01",
        "one_piece02",
      ],
      "shortlist": "one_piece01 one_piece02",
    },
    {
      "name": "ties",
      "recall": 0.6666666666666666,
      "reference": [
        "footwear01|one_piece01",
        "footwear01|one_piece02",
        "footwear01|one_piece03",
      ],
      "shortlist": "one_piece01+footwear01 one_piece02+footwear02 one_piece03+footwear03 one_piece01+footwear02 one_piece02+footwear03 one_piece03+footwear04 one_piece01+footwear03 one_piece02+footwear04 one_piece03+footwear05 one_piece01+footwear04 one_piece02+footwear05 one_piece03+footwear01",
    },
    {
      "name": "legacy labels",
      "recall": 1,
      "reference": [
        "bottom10|top20",
        "bottom08|top18",
        "bottom08|top19",
      ],
      "shortlist": "top18+bottom08 top19+bottom09 top20+bottom10 top18+bottom09 top19+bottom10 top20+bottom08 top18+bottom10 top19+bottom08 top20+bottom09",
    },
    {
      "name": "optional coats",
      "recall": 0.6666666666666666,
      "reference": [
        "one_piece01",
        "one_piece01|outerwear01",
        "one_piece01|outerwear02",
      ],
      "shortlist": "one_piece01+outerwear01 one_piece01+outerwear02 one_piece01+outerwear03 one_piece01+outerwear04",
    },
    {
      "name": "optional accessories",
      "recall": 1,
      "reference": [
        "one_piece01",
        "one_piece02",
        "one_piece03",
      ],
      "shortlist": "one_piece01+accessory01 one_piece02+accessory02 one_piece03+accessory01",
    },
    {
      "name": "mixed bases",
      "recall": 0.3333333333333333,
      "reference": [
        "bottom01|footwear01|outerwear01|top01",
        "bottom01|footwear01|outerwear01|top02",
        "bottom02|footwear01|outerwear01|top01",
      ],
      "shortlist": "top01+bottom01+outerwear01+footwear01+accessory01 one_piece01+outerwear02+footwear02+accessory02 top02+bottom02+outerwear03+footwear03+accessory01 one_piece02+outerwear04+footwear04+accessory02 top01+bottom02+outerwear01+footwear05+accessory01 one_piece03+outerwear02+footwear01+accessory02 top02+bottom01+outerwear03+footwear02+accessory01 top01+bottom01+outerwear02+footwear02+accessory02 one_piece01+outerwear03+footwear03+accessory01 top02+bottom02+outerwear04+footwear04+accessory02 one_piece02+outerwear01+footwear05+accessory01 top01+bottom02+outerwear02+footwear01+accessory02 one_piece03+outerwear03+footwear02+accessory01 top02+bottom01+outerwear04+footwear03+accessory02 top01+bottom01+outerwear03+footwear03+accessory01 one_piece01+outerwear04+footwear04+accessory02 top02+bottom02+outerwear01+footwear05+accessory01 one_piece02+outerwear02+footwear01+accessory02 top01+bottom02+outerwear03+footwear02+accessory01 one_piece03+outerwear04+footwear03+accessory02 top02+bottom01+outerwear01+footwear04+accessory01 top01+bottom01+outerwear04+footwear04+accessory02 one_piece01+outerwear01+footwear05+accessory01 top02+bottom02+outerwear02+footwear01+accessory02",
    },
    {
      "name": "fixed top02",
      "recall": 0.3333333333333333,
      "reference": [
        "bottom01|footwear01|outerwear01|top02",
        "bottom02|footwear01|outerwear01|top02",
        "bottom01|footwear01|outerwear02|top02",
      ],
      "shortlist": "top02+bottom01+outerwear01+footwear01+accessory01 top02+bottom02+outerwear02+footwear02+accessory02 top02+bottom01+outerwear02+footwear02+accessory01 top02+bottom02+outerwear03+footwear03+accessory02 top02+bottom01+outerwear03+footwear03+accessory01 top02+bottom02+outerwear04+footwear04+accessory02 top02+bottom01+outerwear04+footwear04+accessory01 top02+bottom02+outerwear01+footwear05+accessory02",
    },
    {
      "name": "fixed bottom01",
      "recall": 0.3333333333333333,
      "reference": [
        "bottom01|footwear01|outerwear01|top01",
        "bottom01|footwear01|outerwear01|top02",
        "bottom01|footwear01|outerwear02|top01",
      ],
      "shortlist": "top01+bottom01+outerwear01+footwear01+accessory01 top02+bottom01+outerwear02+footwear02+accessory02 top01+bottom01+outerwear02+footwear02+accessory01 top02+bottom01+outerwear03+footwear03+accessory02 top01+bottom01+outerwear03+footwear03+accessory01 top02+bottom01+outerwear04+footwear04+accessory02 top01+bottom01+outerwear04+footwear04+accessory01 top02+bottom01+outerwear01+footwear05+accessory02",
    },
    {
      "name": "fixed one_piece03",
      "recall": 0.3333333333333333,
      "reference": [
        "footwear01|one_piece03",
        "footwear01|one_piece03|outerwear01",
        "footwear01|one_piece03|outerwear02",
      ],
      "shortlist": "one_piece03+outerwear01+footwear01+accessory01 one_piece03+outerwear02+footwear02+accessory02 one_piece03+outerwear03+footwear03+accessory01 one_piece03+outerwear04+footwear04+accessory02",
    },
    {
      "name": "fixed footwear05",
      "recall": 1,
      "reference": [
        "bottom01|footwear05|outerwear01|top01",
        "bottom01|footwear05|outerwear01|top02",
        "bottom02|footwear05|outerwear01|top01",
      ],
      "shortlist": "top01+bottom01+outerwear01+footwear05+accessory01 one_piece01+outerwear02+footwear05+accessory02 top02+bottom02+outerwear03+footwear05+accessory01 one_piece02+outerwear04+footwear05+accessory02 top01+bottom02+outerwear01+footwear05+accessory01 one_piece03+outerwear02+footwear05+accessory02 top02+bottom01+outerwear03+footwear05+accessory01 top01+bottom01+outerwear02+footwear05+accessory02 one_piece01+outerwear03+footwear05+accessory01 top02+bottom02+outerwear04+footwear05+accessory02 one_piece02+outerwear01+footwear05+accessory01 top01+bottom02+outerwear02+footwear05+accessory02 one_piece03+outerwear03+footwear05+accessory01 top02+bottom01+outerwear04+footwear05+accessory02 top01+bottom01+outerwear03+footwear05+accessory01 one_piece01+outerwear04+footwear05+accessory02 top02+bottom02+outerwear01+footwear05+accessory01 one_piece02+outerwear02+footwear05+accessory02 top01+bottom02+outerwear03+footwear05+accessory01 one_piece03+outerwear04+footwear05+accessory02 top02+bottom01+outerwear01+footwear05+accessory01 top01+bottom01+outerwear04+footwear05+accessory02 one_piece01+outerwear01+footwear05+accessory01 top02+bottom02+outerwear02+footwear05+accessory02",
    },
    {
      "name": "fixed outerwear04",
      "recall": 0.6666666666666666,
      "reference": [
        "bottom01|footwear01|outerwear04|top01",
        "bottom01|footwear01|outerwear04|top02",
        "bottom02|footwear01|outerwear04|top01",
      ],
      "shortlist": "top01+bottom01+outerwear04+footwear01+accessory01 one_piece01+outerwear04+footwear02+accessory02 top02+bottom02+outerwear04+footwear03+accessory01 one_piece02+outerwear04+footwear04+accessory02 top01+bottom02+outerwear04+footwear05+accessory01 one_piece03+outerwear04+footwear01+accessory02 top02+bottom01+outerwear04+footwear02+accessory01 top01+bottom01+outerwear04+footwear02+accessory02 one_piece01+outerwear04+footwear03+accessory01 top02+bottom02+outerwear04+footwear04+accessory02 one_piece02+outerwear04+footwear05+accessory01 top01+bottom02+outerwear04+footwear01+accessory02 one_piece03+outerwear04+footwear02+accessory01 top02+bottom01+outerwear04+footwear03+accessory02 top01+bottom01+outerwear04+footwear03+accessory01 one_piece01+outerwear04+footwear04+accessory02 top02+bottom02+outerwear04+footwear05+accessory01 one_piece02+outerwear04+footwear01+accessory02 top01+bottom02+outerwear04+footwear02+accessory01 one_piece03+outerwear04+footwear03+accessory02 top02+bottom01+outerwear04+footwear04+accessory01 top01+bottom01+outerwear04+footwear04+accessory02 one_piece01+outerwear04+footwear05+accessory01 top02+bottom02+outerwear04+footwear01+accessory02",
    },
    {
      "name": "fixed accessory02",
      "recall": 0.3333333333333333,
      "reference": [
        "bottom01|footwear01|outerwear01|top01",
        "bottom01|footwear01|outerwear01|top02",
        "bottom02|footwear01|outerwear01|top01",
      ],
      "shortlist": "top01+bottom01+outerwear01+footwear01+accessory02 one_piece01+outerwear02+footwear02+accessory02 top02+bottom02+outerwear03+footwear03+accessory02 one_piece02+outerwear04+footwear04+accessory02 top01+bottom02+outerwear01+footwear05+accessory02 one_piece03+outerwear02+footwear01+accessory02 top02+bottom01+outerwear03+footwear02+accessory02 top01+bottom01+outerwear02+footwear02+accessory02 one_piece01+outerwear03+footwear03+accessory02 top02+bottom02+outerwear04+footwear04+accessory02 one_piece02+outerwear01+footwear05+accessory02 top01+bottom02+outerwear02+footwear01+accessory02 one_piece03+outerwear03+footwear02+accessory02 top02+bottom01+outerwear04+footwear03+accessory02 top01+bottom01+outerwear03+footwear03+accessory02 one_piece01+outerwear04+footwear04+accessory02 top02+bottom02+outerwear01+footwear05+accessory02 one_piece02+outerwear02+footwear01+accessory02 top01+bottom02+outerwear03+footwear02+accessory02 one_piece03+outerwear04+footwear03+accessory02 top02+bottom01+outerwear01+footwear04+accessory02 top01+bottom01+outerwear04+footwear04+accessory02 one_piece01+outerwear01+footwear05+accessory02 top02+bottom02+outerwear02+footwear01+accessory02",
    },
    {
      "name": "late strong pair",
      "recall": 0.6666666666666666,
      "reference": [
        "bottom01|top26",
        "bottom01|top01",
        "bottom01|top02",
      ],
      "shortlist": "top01+bottom01 top02+bottom01 top03+bottom01 top04+bottom01 top05+bottom01 top06+bottom01 top07+bottom01 top08+bottom01 top09+bottom01 top10+bottom01 top11+bottom01 top12+bottom01 top13+bottom01 top14+bottom01 top15+bottom01 top16+bottom01 top17+bottom01 top18+bottom01 top19+bottom01 top20+bottom01 top21+bottom01 top22+bottom01 top23+bottom01 top24+bottom01",
    },
    {
      "name": "large",
      "recall": 0,
      "reference": [
        "bottom10|footwear01|top20",
        "bottom10|footwear02|top20",
        "bottom10|footwear03|top20",
      ],
      "shortlist": "top01+bottom01+outerwear01+footwear01 top02+bottom02+outerwear02+footwear02 top03+bottom03+outerwear03+footwear03 top04+bottom04+outerwear04+footwear04 top05+bottom05+outerwear01+footwear05 top06+bottom06+outerwear02+footwear01 top07+bottom07+outerwear03+footwear02 top08+bottom08+outerwear04+footwear03 top09+bottom09+outerwear01+footwear04 top10+bottom10+outerwear02+footwear05 top11+bottom01+outerwear03+footwear01 top12+bottom02+outerwear04+footwear02 top13+bottom03+outerwear01+footwear03 top14+bottom04+outerwear02+footwear04 top15+bottom05+outerwear03+footwear05 top16+bottom06+outerwear04+footwear01 top17+bottom07+outerwear01+footwear02 top18+bottom08+outerwear02+footwear03 top19+bottom09+outerwear03+footwear04 top20+bottom10+outerwear04+footwear05 top01+bottom02+outerwear01+footwear01 top02+bottom03+outerwear02+footwear02 top03+bottom04+outerwear03+footwear03 top04+bottom05+outerwear04+footwear04",
    },
    {
      "name": "many shoes",
      "recall": 1,
      "reference": [
        "footwear01|one_piece01",
        "footwear02|one_piece01",
        "footwear03|one_piece01",
      ],
      "shortlist": "one_piece01+footwear01 one_piece01+footwear02 one_piece01+footwear03 one_piece01+footwear04",
    },
    {
      "name": "style",
      "recall": 1,
      "reference": [
        "bottom02|top01",
        "bottom01|top01",
      ],
      "shortlist": "top01+bottom01 top01+bottom02",
    },
    {
      "name": "fit",
      "recall": 1,
      "reference": [
        "bottom02|top01",
        "bottom01|top01",
      ],
      "shortlist": "top01+bottom01 top01+bottom02",
    },
    {
      "name": "pattern",
      "recall": 1,
      "reference": [
        "bottom02|top01",
        "bottom01|top01",
      ],
      "shortlist": "top01+bottom01 top01+bottom02",
    },
  ],
};
