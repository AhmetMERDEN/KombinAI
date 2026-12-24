-- Preserve existing codes and their category checks alongside Turkish display labels.
alter table public.garments
  drop constraint garments_color_check,
  drop constraint valid_subtype,
  add constraint garments_color_check check (
    (char_length(color) <= 60 and color collate "C" ~
      '^[A-ZÇĞİÖŞÜÂÎÛ][a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ0-9]*([ -][a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ0-9]+)*$') or
    color in (
    'black', 'white', 'gray', 'beige', 'brown', 'blue', 'green',
    'red', 'orange', 'yellow', 'purple', 'pink', 'multicolor', 'unknown'
  )),
  add constraint valid_subtype check (subtype is null or
    (char_length(subtype) <= 60 and subtype collate "C" ~
      '^[A-ZÇĞİÖŞÜÂÎÛ][a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ0-9]*([ -][a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ0-9]+)*$') or
    (category = 'top' and subtype in ('tshirt', 'shirt', 'blouse', 'sweater', 'hoodie')) or
    (category = 'bottom' and subtype in ('trousers', 'jeans', 'shorts', 'skirt')) or
    (category = 'one_piece' and subtype in ('dress', 'jumpsuit')) or
    (category = 'outerwear' and subtype in ('jacket', 'coat', 'trench_coat')) or
    (category = 'footwear' and subtype in ('sneakers', 'boots', 'sandals', 'heels')) or
    (category = 'accessory' and subtype in ('bag', 'belt', 'jewelry', 'hat', 'scarf'))
  );
