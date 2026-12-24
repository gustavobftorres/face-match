mock_provider "aws" {
  mock_data "aws_subnets" {
    defaults = {
      ids = ["subnet-0aaaaaaaaaaaaaaa1", "subnet-0aaaaaaaaaaaaaaa2"]
    }
  }
}

variables {
  name_prefix              = "facematch-production"
  parameter_path           = "/facematch/production/database"
  vpc_id                   = "vpc-0ddddddddddddddd0"
  client_security_group_id = "sg-0bbbbbbbbbbbbbbb0"
  availability_zone        = "us-east-1a"
}

run "created_in_first_zone" {
  command = apply

  assert {
    condition     = aws_db_instance.this.availability_zone == "us-east-1a"
    error_message = "The database is created in the zone it was given."
  }
}

run "later_zone_change_does_not_touch_the_database" {
  command = plan

  variables {
    availability_zone = "us-east-1b"
  }

  assert {
    condition     = aws_db_instance.this.availability_zone == "us-east-1a"
    error_message = "A different zone after creation must be ignored instead of replacing the database."
  }
}
