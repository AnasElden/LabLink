-- Sample data. User accounts are created by the server's seed script (hashed passwords), added in M3.
INSERT INTO equipment (name, category, lab_location, description, under_maintenance) VALUES
  ('Arduino Uno Kit', 'microcontrollers', 'Lab B101', 'Uno board, breadboard, jumper wires, LEDs', false),
  ('Arduino Mega Kit', 'microcontrollers', 'Lab B101', 'Mega 2560 with sensor shield', false),
  ('Digital Oscilloscope', 'electronics', 'Lab B204', 'Rigol DS1054Z, 4 channels, 50 MHz', false),
  ('Analog Oscilloscope', 'electronics', 'Lab B204', '2 channels, 20 MHz', true),
  ('Ultrasonic Sensor Pack', 'sensors', 'Lab B101', '5x HC-SR04', false),
  ('Temperature Sensor Pack', 'sensors', 'Lab B101', '5x DHT22', false),
  ('DSLR Camera', 'cameras', 'Media Lab', 'Canon EOS with 18-55mm lens', false),
  ('Development Laptop', 'laptops', 'Lab C010', 'Core i7, 16 GB RAM, Ubuntu', false);
