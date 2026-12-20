package main

import (
	"encoding/json"
	"fmt"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"

	"sigs.k8s.io/yaml"
)

// Helper functions

func getResourceTypeFromString(resourceType string) ResourceType {
	switch resourceType {
	case "agent":
		return ResourceAgent
	case "team":
		return ResourceTeam
	case "model":
		return ResourceModel
	case "tool":
		return ResourceTool
	case "query":
		return ResourceQuery
	default:
		return ""
	}
}

func printResourceJSON(resource *unstructured.Unstructured) error {
	jsonData, err := json.MarshalIndent(resource.Object, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to marshal resource to JSON: %v", err)
	}
	fmt.Println(string(jsonData))
	return nil
}

func printResourceYAML(resource *unstructured.Unstructured) error {
	// Create a clean version without technical metadata
	cleanResource := make(map[string]interface{})

	// Keep essential fields
	cleanResource["apiVersion"] = resource.Object["apiVersion"]
	cleanResource["kind"] = resource.Object["kind"]

	// Simplified metadata with only name and namespace
	metadata := make(map[string]interface{})
	if originalMeta, found := resource.Object["metadata"]; found {
		if metaMap, ok := originalMeta.(map[string]interface{}); ok {
			if name, exists := metaMap["name"]; exists {
				metadata["name"] = name
			}
			if namespace, exists := metaMap["namespace"]; exists {
				metadata["namespace"] = namespace
			}
			if creationTimestamp, exists := metaMap["creationTimestamp"]; exists {
				metadata["creationTimestamp"] = creationTimestamp
			}
		}
	}
	cleanResource["metadata"] = metadata

	// Keep spec as-is
	if spec, found := resource.Object["spec"]; found {
		cleanResource["spec"] = spec
	}

	// Keep status if present
	if status, found := resource.Object["status"]; found {
		cleanResource["status"] = status
	}

	yamlData, err := yaml.Marshal(cleanResource)
	if err != nil {
		return fmt.Errorf("failed to marshal resource to YAML: %v", err)
	}
	fmt.Print(string(yamlData))
	return nil
}
